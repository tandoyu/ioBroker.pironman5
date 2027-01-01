"""Preserve pip check's safety checks without rejecting unrelated OS metadata."""
import json
import re
import subprocess
import sys
from pathlib import Path

# pip check prints one diagnostic per line, and exits 1 for dependency conflicts.
DIAGNOSTIC = re.compile(r'^\S+ \S+ (?:requires .+, which is not installed\.|has requirement .+, but you have .+\.|is not supported on this platform\.?)$')
ROOTS = (
    "pironman5", "pm_auto", "sf_rpi_status", "requests", "psutil", "pyudev",
    "argcomplete", "Pillow", "smbus2", "evdev", "rpi.lgpio",
    "adafruit-circuitpython-neopixel-spi", "adafruit_platformdetect",
    "Adafruit-Blinka", "adafruit-circuitpython-typing", "Adafruit-PureIO",
    "pyftdi", "setuptools", "wheel", "build",
)

def diagnostics():
    result = subprocess.run([sys.executable, "-m", "pip", "check"],
                            capture_output=True, text=True, check=False)
    if result.stdout:
        print(result.stdout, end="", flush=True)
    if result.stderr:
        print(result.stderr, end="", file=sys.stderr, flush=True)
    lines = result.stdout.strip().splitlines()
    if result.returncode == 0 and lines == ["No broken requirements found."]:
        return set()
    if result.returncode != 1 or not lines or any(not DIAGNOSTIC.fullmatch(x) for x in lines):
        raise RuntimeError("pip check failed unexpectedly; see output above.")
    return set(lines)

def runtime_names():
    # Resolve active requirements, including requested extras, not unrelated
    # packages made visible by --system-site-packages.
    from importlib.metadata import distribution
    from packaging.requirements import Requirement
    from packaging.utils import canonicalize_name
    pending = [Requirement(name) for name in ROOTS]
    checked = set()
    names = set()
    while pending:
        req = pending.pop()
        name = canonicalize_name(req.name)
        dist = distribution(req.name)
        if req.specifier and not req.specifier.contains(dist.version, prereleases=True):
            raise RuntimeError(f"Unsatisfied runtime requirement: {req}; installed {dist.version}")
        names.add(name)
        for extra in {""} | set(req.extras):
            key = (name, extra)
            if key in checked:
                continue
            checked.add(key)
            for raw in dist.requires or ():
                dep = Requirement(raw)
                if dep.marker is None or dep.marker.evaluate({"extra": extra}):
                    pending.append(dep)
    return names

def verify(before, after, required_names):
    from packaging.utils import canonicalize_name
    fatal = {line for line in after
             if line not in before or canonicalize_name(line.split()[0]) in required_names}
    for line in sorted(after - fatal):
        print("Pre-existing unrelated system conflict (ignored): " + line)
    if fatal:
        raise RuntimeError("Python dependency validation failed:\n" + "\n".join(sorted(fatal)))

def main():
    mode, filename = sys.argv[1:]
    path = Path(filename)
    if mode == "baseline":
        path.write_text(json.dumps(sorted(diagnostics())) + "\n")
    elif mode == "verify":
        after = diagnostics()
        verify(set(json.loads(path.read_text())), after, runtime_names())
        print("Pironman Python dependencies verified.")
    else:
        raise ValueError(mode)

if __name__ == "__main__":
    main()
