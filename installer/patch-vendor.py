"""Apply the local OLED changes to a private staging copy, never the archives."""
import hashlib
import json
import sys
from pathlib import Path
base = Path(sys.argv[1])
manifest = json.loads(Path(__file__).with_name('oled-patches.json').read_text())
mode = sys.argv[2] if len(sys.argv)>2 else 'apply'
def digest(b):
    return hashlib.sha256(b).hexdigest()
prepared = {}
for name, entry in manifest.items():
    # Staging paths include repository prefix, the installed paths do not.
    path = base / (name if mode == 'apply' else name.split('/',1)[1])
    contents = path.read_bytes()
    if mode == 'verify':
        if digest(contents) != entry['patched']:
            raise SystemExit(f'Unbekannter installierter Stand: {path}')
        continue
    if mode != 'apply' or digest(contents) != entry['original']:
        raise SystemExit(f'Unbekannter Originalstand: {path}')
    s = contents.decode()
    for old,new in entry['replacements']:
        if s.count(old)!=1:
            raise SystemExit(f'Patch-Anker nicht eindeutig: {path}')
        s=s.replace(old,new,1)
    s += '\n# Modified by Pironman5 Control project, 2026-12-30; see installer/oled-patches.json.\n'
    compile(s,str(path),'exec')
    if digest(s.encode()) != entry['patched']:
        raise SystemExit(f'Patch-Prüfsumme falsch: {path}')
    prepared[path]=s
for path,s in prepared.items():
    path.write_bytes(s.encode())
    print('OLED-Patch:',path.name)
if mode=='verify':
    print('Installierte OLED-Patches: OK')
