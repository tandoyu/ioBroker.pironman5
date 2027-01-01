#!/usr/bin/python3
"""Remove only the exact installer-owned overlay entry, never restore an old full config."""
import os
import stat
import sys
import tempfile
from pathlib import Path

BLOCK = b'\n[all]\n# Pironman5 local installer\ndtoverlay=sunfounder-pironman5\n'
ENTRY = b'# Pironman5 local installer\ndtoverlay=sunfounder-pironman5\n'

def remove_owned_block(data):
    if data.count(BLOCK) != 1 or data.count(ENTRY) != 1:
        raise ValueError('Installer-owned boot block missing or ambiguous.')
    before, after = data.split(BLOCK)
    if not after.strip():
        return before + after
    # Keep the [all] selector if later user settings depend on it.
    return before + b'\n[all]\n' + after

def main():
    path = Path('/boot/firmware/config.txt')
    if path.is_symlink() or not path.is_file():
        raise ValueError('Unexpected boot config.')
    original = path.read_bytes()
    updated = remove_owned_block(original)
    if sys.argv[1:] == ['--check']:
        return
    if sys.argv[1:]:
        raise ValueError('Unknown arguments.')
    meta = path.stat()
    fd,temp = tempfile.mkstemp(prefix='.pironman5-',dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as f:
            f.write(updated)
            f.flush()
            os.fsync(f.fileno())
        if stat.S_IMODE(os.stat(temp).st_mode) != stat.S_IMODE(meta.st_mode):
            os.chmod(temp,stat.S_IMODE(meta.st_mode))
        if path.read_bytes()!=original:
            raise ValueError('Boot configuration changed concurrently.')
        os.replace(temp,path)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)

if __name__=='__main__':
    main()
