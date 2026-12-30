#!/bin/bash
set -euo pipefail
export LC_ALL=C
die(){ echo "Pironman5: $*" >&2; exit 1; }
[[ "$(tr -d '\000' </proc/device-tree/model 2>/dev/null)" == *"Raspberry Pi 5"* ]] || die "Nur Raspberry Pi 5."
. /etc/os-release
[[ "${VERSION_CODENAME:-}" = trixie && "$(dpkg --print-architecture)" = arm64 ]] || die "Nur Trixie ARM64."
[[ "$(findmnt -no SOURCE /)" = /dev/mmcblk0p2 && "$(findmnt -no SOURCE /boot/firmware)" = /dev/mmcblk0p1 ]] || die "Ersttest nur auf SD-Karte."
# Allow NVMe only when no partition is mounted, swapped or used by a stacked block device.
# lsblk works with device identities rather than mount-source aliases (UUID, mapper, etc.).
/usr/bin/python3 -B - <<'PY_NVME' || die "NVMe-Prüfung fehlgeschlagen: Alle NVMe-Laufwerke müssen unbenutzt sein."
import json
import re
import subprocess
import sys
from pathlib import Path

def check_nvme(devices):
    def visit(node, on_nvme=False):
        name = node["name"]
        kind = node["type"]
        nvme = on_nvme or bool(re.fullmatch(r"/dev/nvme[0-9]+(?:c[0-9]+)?n[0-9]+(?:p[0-9]+)?", name))
        mounts = node["mountpoints"]
        if not isinstance(mounts, list):
            raise ValueError(f"Mountstatus unklar: {name}")
        if nvme:
            if any(m is not None and m != "" for m in mounts):
                raise ValueError(f"NVMe eingehängt oder als Swap aktiv: {name}")
            if kind not in ("disk", "part"):
                raise ValueError(f"NVMe hat ein aktives Blockgerät: {name} ({kind})")
        for child in node.get("children", []):
            visit(child, nvme)
    for node in devices:
        visit(node)

if __name__ == "__main__":
    try:
        devices = json.loads(subprocess.check_output(
            ["/usr/bin/lsblk", "--json", "--paths", "--output", "NAME,TYPE,MOUNTPOINTS"],
            text=True, timeout=15
        ))["blockdevices"]
        check_nvme(devices)
        for block in Path("/sys/class/block").glob("nvme*n*"):
            holders = block / "holders"
            if not holders.is_dir() or any(holders.iterdir()):
                raise ValueError(f"NVMe hat aktive Blockgeräte oder Status unklar: {block.name}")
    except Exception as exc:
        sys.exit(str(exc))
PY_NVME
for p in /opt/pironman5 /opt/pironman5-control /opt/pipower5 /etc/systemd/system/pironman5.service /etc/systemd/system/pironman5-control.service /etc/systemd/system/pironman5-fan-control.service /etc/systemd/system/pironman5-fan-control.socket /etc/sudoers.d/pironman5 /usr/local/bin/pironman5 /usr/bin/pironman5 /var/log/pironman5 /etc/modules-load.d/pironman5-local.conf /usr/local/lib/pironman5-fan-control /etc/pironman5-control /var/lib/pironman5-control /var/lib/pironman5-fan-control; do
 [[ ! -e "$p" && ! -L "$p" ]] || die "Vorhandener Stand: $p"
done
for name in pironman5 pironman-control; do
 if getent passwd "$name" >/dev/null || getent group "$name" >/dev/null; then die "Benutzer oder Gruppe $name existiert."; fi
done
[[ -d /boot/firmware/overlays && -f /boot/firmware/config.txt ]] || die "Boot-Konfiguration fehlt."
[[ -r /boot/firmware/overlays/sunfounder-pironman5.dtbo ]] || die "Raspberry-Pi-Systemoverlay fehlt."
if grep -Eq '^[[:space:]]*dtoverlay[[:space:]]*=[[:space:]]*sunfounder-' /boot/firmware/config.txt; then die "Vorhandenes SunFounder-Overlay."; fi
listeners=$(ss -H -ltn 'sport = :8095')
[[ -z "$listeners" ]] || die "Port 8095 belegt."
for group in video spi gpio i2c input; do getent group "$group" >/dev/null || die "Hardwaregruppe $group fehlt."; done
