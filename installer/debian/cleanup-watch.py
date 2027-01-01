#!/usr/bin/python3
"""Fail-closed, host-local adapter deletion detector; runs as iobroker, never root."""
import json
import os
import re
import socket
import subprocess
import sys
import time
from pathlib import Path
ROOT = Path('/opt/iobroker')
NAME = 'iobroker.pironman5'
PACKAGE = 'pironman5-control-hardware'
STATE = Path('/var/lib/pironman5-cleanup/observation.json')
APT = ['/usr/bin/apt-get', '--no-auto-remove', 'purge', PACKAGE]
ENV = dict(os.environ, LC_ALL='C', DEBIAN_FRONTEND='noninteractive')
WAIT_SECONDS = 2
RECHECK_SECONDS = 1
MAX_CONFIRM_SECONDS = 45
MIN_CHECKS = 3

def run(args, timeout=30):
    return subprocess.run(args, cwd=ROOT, env=ENV, text=True, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, timeout=timeout, check=False)

def object_result(result, oid):
    out = result.stdout.strip()
    if result.returncode >= 0 and out == f'The object {oid} was not found!':
        return 'missing'
    if result.returncode != 0:
        return 'unknown'
    try:
        data = json.loads(out)
        return 'present' if type(data) is dict and data.get('_id') == oid and data.get('type') == ('adapter' if oid.endswith('.adapter.pironman5') else 'host') else 'unknown'
    except (ValueError, TypeError):
        return 'unknown'

def listing_result(result, host_id):
    """Recognize the complete ordered host listing, never infer absence from an error."""
    if result.returncode != 0:
        return 'unknown'
    rows = {}
    for line in result.stdout.splitlines():
        if not line.strip():
            continue
        match = re.fullmatch(r'[ \t]*(\S+):[ \t]+([a-zA-Z]+)[ \t]+-[ \t]*.*', line)
        if not match:
            return 'unknown'
        oid, kind = match.groups()
        if (oid != host_id and not oid.startswith(host_id + '.')) or oid in rows:
            return 'unknown'
        rows[oid] = kind
    # The adapter target sorts between the adapter folder and alive object.
    # Require both boundaries and the host itself, and reject unordered output.
    if list(rows) != sorted(rows):
        return 'unknown'
    if any(rows.get(host_id + suffix) != kind for suffix, kind in
           (('', 'host'), ('.adapter', 'folder'), ('.alive', 'state'))):
        return 'unknown'
    target = host_id + '.adapter.pironman5'
    if target in rows:
        return 'present' if rows[target] == 'adapter' else 'unknown'
    if any(oid.startswith(target + '.') for oid in rows):
        return 'unknown'
    return 'missing'

def exact_result(host_id, oid, command):
    first = object_result(command(['/usr/bin/iobroker','object','get',host_id]),host_id)
    if first != 'present':
        return 'unknown'
    current = object_result(command(['/usr/bin/iobroker','object','get',oid]),oid)
    if current == 'missing':
        if object_result(command(['/usr/bin/iobroker','object','get',host_id]),host_id) != 'present':
            return 'unknown'
    return current

def observe(host, root=ROOT, command=run, exact=False):
    """Only absence confirmed by a healthy database AND npm manifest AND disk is deletion evidence."""
    host_id = 'system.host.' + host
    oid = host_id + '.adapter.pironman5'
    try:
        manifest = json.loads((root / 'package.json').read_text())
        if type(manifest) is not dict:
            return 'unknown'
        sections = [manifest.get(key, {}) for key in ('dependencies','devDependencies','optionalDependencies','peerDependencies')]
        if any(type(section) is not dict for section in sections):
            return 'unknown'
        declared = any(NAME in section for section in sections)
        package = root / 'node_modules' / NAME
        exists = os.path.lexists(package)
        # A single sorted host listing normally replaces three CLI processes.
        # Unrecognized layout or output falls back to the original exact lookup.
        current = 'unknown' if exact else listing_result(
            command(['/usr/bin/iobroker','list','objects',host_id+'*']),host_id)
        if current == 'unknown':
            current = exact_result(host_id,oid,command)
        if current == 'present' and exists:
            meta = json.loads((package / 'package.json').read_text())
            return 'present' if meta.get('name') == NAME else 'unknown'
        if current != 'missing' or exists or declared:
            return 'unknown'
        # Re-read disk/manifest after the CLI calls to catch a concurrent reinstall.
        fresh = json.loads((root / 'package.json').read_text())
        if type(fresh) is not dict or os.path.lexists(package):
            return 'unknown'
        for key in ('dependencies','devDependencies','optionalDependencies','peerDependencies'):
            section = fresh.get(key,{})
            if type(section) is not dict or NAME in section:
                return 'unknown'
        return 'removed'
    except (OSError, ValueError, TypeError, AttributeError, subprocess.SubprocessError):
        return 'unknown'

def advance(previous, status, host, boot, now):
    if type(previous) is not dict or previous.get('host') != host:
        previous = {}
    armed = previous.get('armed') is True
    failed = previous.get('failed') is True
    same_boot = previous.get('boot') == boot
    base = dict(host=host,boot=boot,armed=armed,failed=failed,count=0,since=None)
    if status == 'present':
        base.update(armed=True,failed=False)
        return base, False
    if status != 'removed' or not armed or failed:
        return base, False
    count, since = previous.get('count'), previous.get('since')
    if not same_boot or type(count) is not int or count < 1 or type(since) not in (int,float) or now < since:
        count,since = 0,now
    base.update(count=count+1,since=since)
    return base, base['count'] >= MIN_CHECKS and now-since >= WAIT_SECONDS

def safe_plan(result):
    if result.returncode != 0:
        return False
    actions = [line.split() for line in result.stdout.splitlines()
               if line.startswith(('Remv ','Purg ','Inst ','Conf '))]
    return bool(actions) and all(len(line)>=2 and line[0] in ('Remv','Purg')
                                 and line[1].split(':')[0] == PACKAGE for line in actions)

def save(state):
    tmp = STATE.with_suffix('.tmp')
    tmp.write_text(json.dumps(state)+'\n')
    os.replace(tmp, STATE)

def confirm(previous, host, boot, root=ROOT):
    # The path unit wakes us as soon as npm removes the package directory.
    # A fallback timer also checks once a minute. Only pending deletion uses
    # the fast polling loop; no continuous CLI calls during normal operation.
    deadline = time.monotonic() + MAX_CONFIRM_SECONDS
    while True:
        status = observe(host, root)
        state, ready = advance(previous,status,host,boot,time.time())
        save(state)
        if ready:
            return state, True
        if status == 'present':
            if not previous.get('armed'):
                print('Pironman cleanup armed: installed adapter observed.',flush=True)
            return state, False
        if not state['armed'] or state['failed'] or os.path.lexists(root / 'node_modules' / NAME):
            return state, False
        if time.monotonic() >= deadline:
            return state, False
        previous = state
        time.sleep(RECHECK_SECONDS)

def main():
    if os.getuid() == 0:
        sys.exit('Cleanup watcher must not run as root.')
    host = socket.gethostname()
    if sys.argv[1:] in (['--check-removed'], ['--check-removed-exact']):
        sys.exit(0 if observe(host, exact=sys.argv[1:] == ['--check-removed-exact']) == 'removed' else 1)
    if sys.argv[1:]:
        sys.exit(2)
    try:
        previous = json.loads(STATE.read_text())
    except (OSError,ValueError):
        previous = {}
    if type(previous) is not dict:
        previous = {}
    boot = Path('/proc/sys/kernel/random/boot_id').read_text().strip()
    state, ready = confirm(previous,host,boot)
    if not ready:
        return
    print('Pironman adapter deletion confirmed; checking package removal.',flush=True)
    # Disarm before privileged operation so failures cannot repeatedly attempt purging.
    state['failed'] = True
    save(state)
    try:
        sudo = ['/usr/bin/sudo','-n']
        args = [APT[0],'-y',*APT[1:]]
        permission = run([*sudo,'-l',*args])
        if permission.returncode != 0:
            raise RuntimeError('No existing permission for exact purge command.')
        plan = run([APT[0],'-s',*APT[1:]],60)
        if not safe_plan(plan):
            raise RuntimeError('Unsafe or unconfirmed APT purge plan.')
        if observe(host) != 'removed':
            raise RuntimeError('Deletion no longer confirmed; no purge.')
        result = run([*sudo,*args],480)
        print(result.stdout,flush=True)
        if result.returncode != 0:
            raise RuntimeError('APT purge failed; inspect log before retrying.')
        # Successful purge removes the timer, service, and observation directory.
    except (OSError,RuntimeError,subprocess.SubprocessError) as e:
        print(f'Pironman cleanup aborted: {e}',file=sys.stderr,flush=True)
        sys.exit(1)

if __name__ == '__main__':
    main()
