#!/bin/bash
set -euo pipefail
export LC_ALL=C
die(){ echo "Pironman5: $*" >&2; exit 1; }
[[ "$(tr -d '\000' </proc/device-tree/model 2>/dev/null)" == *"Raspberry Pi 5"* ]] || die "Nur Raspberry Pi 5."
. /etc/os-release
[[ "${VERSION_CODENAME:-}" = trixie && "$(dpkg --print-architecture)" = arm64 ]] || die "Nur Trixie ARM64."
[[ "$(findmnt -no SOURCE /)" = /dev/mmcblk0p2 && "$(findmnt -no SOURCE /boot/firmware)" = /dev/mmcblk0p1 ]] || die "Ersttest nur auf SD-Karte."
# Other disks are not an installation prerequisite. Ensure managed paths stay on SD.
for managed in /etc /opt /usr /usr/local /var /var/lib /var/log /var/backups /opt/pironman5 /opt/pironman5-control /var/lib/pironman5-hardware /var/lib/pironman5-control /var/lib/pironman5-fan-control /var/log/pironman5 /usr/local/lib/pironman5-fan-control; do
 [[ -e "$managed" ]] || continue
 [[ "$(findmnt -no SOURCE -T "$managed")" = /dev/mmcblk0p2 ]] || die "Installationspfad nicht auf Test-SD: $managed"
done
# Recognize only our own layouts. Unknown partial installations fail closed.
state=/var/lib/pironman5-hardware/status
mode=${1:-auto}
if [[ "$mode" = auto ]]; then
 if [[ ! -e "$state" && ! -L "$state" ]]; then
  mode=fresh
 else
  [[ -f "$state" && ! -L "$state" && "$(stat -c %u "$state")" = 0 ]] || die "Unbekannte Statusdatei."
  case "$(cat "$state")" in
   failed) mode=repair ;;
   ready-reboot|ready-live|ready-start-error) mode=update ;;
   *) die "Unbekannter Installationsstatus." ;;
  esac
 fi
fi
absent(){ [[ ! -e "$1" && ! -L "$1" ]] || die "Vorhandener Stand: $1"; }
rootpath(){
 [[ -e "$1" && ! -L "$1" && "$(stat -c %u "$1")" = 0 ]] || die "Kein sicherer root-eigener Pfad: $1"
 local perm
 perm=$(stat -c %a "$1")
 (( (8#$perm & 0022) == 0 )) || die "Pfad ist fremd beschreibbar: $1"
}
nouser(){ if getent passwd "$1" >/dev/null || getent group "$1" >/dev/null; then die "Benutzer oder Gruppe $1 existiert."; fi; }
ownuser(){
 local record uid groupid
 record=$(getent passwd "$1") || die "Benutzer $1 fehlt."
 uid=$(cut -d: -f3 <<<"$record"); groupid=$(cut -d: -f4 <<<"$record")
 [[ "$uid" =~ ^[0-9]+$ && "$uid" -gt 0 && "$uid" -lt 1000 ]] || die "Kein Systembenutzer: $1"
 [[ "$(getent group "$1" | cut -d: -f3)" = "$groupid" ]] || die "Gruppen-ID stimmt nicht: $1"
}
base_paths=(/opt/pironman5 /var/log/pironman5)
late_paths=(/opt/pironman5/config.json /opt/pironman5/.variant /opt/pironman5/.no_dashboard /opt/pironman5-control /etc/systemd/system/pironman5.service /etc/systemd/system/pironman5-control.service /etc/systemd/system/pironman5-fan-control.service /etc/systemd/system/pironman5-fan-control.socket /etc/sudoers.d/pironman5 /usr/local/bin/pironman5 /etc/modules-load.d/pironman5-local.conf /usr/local/lib/pironman5-fan-control /etc/pironman5-control /var/lib/pironman5-control /var/lib/pironman5-fan-control)
absent /opt/pipower5
absent /usr/bin/pironman5
[[ -d /boot/firmware/overlays && -f /boot/firmware/config.txt ]] || die "Boot-Konfiguration fehlt."
[[ -r /boot/firmware/overlays/sunfounder-pironman5.dtbo ]] || die "Raspberry-Pi-Systemoverlay fehlt."
for group in video spi gpio i2c input; do getent group "$group" >/dev/null || die "Hardwaregruppe $group fehlt."; done
case "$mode" in
 fresh)
  for p in "${base_paths[@]}" "${late_paths[@]}"; do absent "$p"; done
  nouser pironman5
  nouser pironman-control
  ;;
 repair|update)
  rootpath /opt/pironman5
  rootpath /opt/pironman5/venv
  [[ -d /opt/pironman5/venv && -x /opt/pironman5/venv/bin/python3 && "$(readlink -f /opt/pironman5/venv/bin/python3)" = "$(readlink -f /usr/bin/python3)" ]] || die "Unbekannte Python-Umgebung."
  # Root later runs the venv. Never execute it if files/dirs may be modified by other users.
  bad=$(find /opt/pironman5/venv -xdev \( -type d -o -type f \) \( ! -uid 0 -o -perm /022 \) -print -quit)
  [[ -z "$bad" ]] || die "Python-Umgebung nicht root-geschützt: $bad"
  ownuser pironman5
  [[ -d /var/log/pironman5 && ! -L /var/log/pironman5 && "$(stat -c %u /var/log/pironman5)" = "$(id -u pironman5)" ]] || die "Unbekannter Log-Ordner."
  if [[ "$mode" = repair ]]; then
   # Only resume before config generation, service creation or boot changes.
   # This is the exact checkpoint reached by the observed v0.3.2 failure.
   for p in "${late_paths[@]}"; do absent "$p"; done
   nouser pironman-control
  else
   ownuser pironman-control
   [[ -f /opt/pironman5/config.json && ! -L /opt/pironman5/config.json && -f /opt/pironman5/.variant && -f /opt/pironman5/.no_dashboard ]] || die "Hardwarekonfiguration unvollständig."
   for p in /opt/pironman5-control /opt/pironman5-control/app.py /opt/pironman5-control/index.html /usr/local/lib/pironman5-fan-control /usr/local/lib/pironman5-fan-control/daemon.py /etc/pironman5-control /etc/pironman5-control/network.conf /etc/systemd/system/pironman5.service /etc/systemd/system/pironman5-control.service /etc/systemd/system/pironman5-fan-control.service /etc/systemd/system/pironman5-fan-control.socket /etc/sudoers.d/pironman5 /etc/modules-load.d/pironman5-local.conf; do rootpath "$p"; done
   [[ -L /usr/local/bin/pironman5 && "$(readlink /usr/local/bin/pironman5)" = /opt/pironman5/venv/bin/pironman5 ]] || die "Unbekannter Pironman-Launcher."
  fi
  ;;
 *) die "Unbekannter Installationsmodus." ;;
esac
if [[ "$mode" = update ]]; then
 [[ "$(grep -Ec '^[[:space:]]*dtoverlay[[:space:]]*=[[:space:]]*sunfounder-' /boot/firmware/config.txt)" = 1 ]] || die "Unbekannte Overlay-Konfiguration."
 grep -Fxq 'dtoverlay=sunfounder-pironman5' /boot/firmware/config.txt || die "Pironman-Overlay fehlt."
else
 if grep -Eq '^[[:space:]]*dtoverlay[[:space:]]*=[[:space:]]*sunfounder-' /boot/firmware/config.txt; then die "Vorhandenes SunFounder-Overlay."; fi
 listeners=$(ss -H -ltn 'sport = :8095')
 [[ -z "$listeners" ]] || die "Port 8095 belegt."
fi
printf '%s\n' "$mode"
