#!/bin/bash
set -Eeuo pipefail
export LC_ALL=C
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
DIR="$(cd ../.. && pwd)"
cd "$DIR"
INST="$DIR/installer"
DASH="$DIR/dashboard"
PM=/opt/pironman5
CONF=$PM/config.json
VENV=$PM/venv/bin/python3
APP=/opt/pironman5-control
FAN=/usr/local/lib/pironman5-fan-control
UNIT=/etc/systemd/system
fail(){ echo "ABBRUCH: $*" >&2; exit 1; }
trap 'echo "Abbruch in Zeile $LINENO. Keine weiteren Installationsschritte. Sicherung behalten." >&2' ERR

[ "$(id -u)" = 0 ] || fail "Root erforderlich."
sha256sum -c SHA256SUMS >/dev/null
mode=${1:-fresh}
bash "$INST/debian/preflight.sh" "$mode"
network=$(/usr/bin/python3 -B "$INST/debian/network.py")
read -r lan host <<< "$network"
[ -n "$lan" ] && [ -n "$host" ] || fail "LAN fehlt."
validate_config(){
 /usr/bin/python3 - "$1" "$DIR" <<'PY'
import sys,json,ast
from pathlib import Path
p=Path(sys.argv[1])
if not p.is_file(): sys.exit('Konfiguration fehlt.')
c=json.loads(p.read_text())['system']
if c.get('enable_history') is not False: sys.exit('enable_history muss ausdrücklich false sein.')
tree=ast.parse((Path(sys.argv[2])/'dashboard'/'app.py').read_text())
rules=next(n for n in tree.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='RULES' for t in n.targets))
keys={k.value for k in rules.value.keys}
if keys-c.keys(): sys.exit('Fehlende Konfigurationsfelder: '+', '.join(sorted(keys-c.keys())))
PY
}
BACKUP=""
backup_dir(){ BACKUP=$(mktemp -d /var/backups/pironman5-komplett.XXXXXXXX); chmod 700 "$BACKUP"; echo "Sicherung: $BACKUP"; }
version_check(){
 [ -x "$VENV" ] || fail "Pironman5-Installation fehlt."
 "$VENV" -c 'import importlib.metadata as m,sys; print(m.version("pironman5"),m.version("pm_auto")); sys.exit(0 if (m.version("pironman5"),m.version("pm_auto"),m.version("sf_rpi_status"))==("1.4.4","2.0.10","1.1.8") else 1)'
}

verify_patches(){
 local purelib
 purelib=$("$VENV" -c 'import sysconfig; print(sysconfig.get_paths()["purelib"])')
 "$VENV" "$INST/patch-vendor.py" "$purelib" verify
}
 backup_dir
 cp -a /boot/firmware/config.txt "$BACKUP/boot-config.txt"
 if [[ "$mode" = fresh ]]; then
  mkdir -m 0700 "$BACKUP/staging"
  for p in pironman5 pm_auto sf_rpi_status; do
   tar -xzf "$DIR/vendor/$p/source.tar.gz" -C "$BACKUP/staging" --no-same-owner --no-same-permissions
  done
  /usr/bin/python3 "$INST/patch-vendor.py" "$BACKUP/staging"
  groupadd --system pironman5
  useradd --system --gid pironman5 --groups video,spi,gpio,i2c,input --home-dir "$PM" --no-create-home --shell /usr/sbin/nologin pironman5
  install -d -m 0755 "$PM"
  install -d -m 0750 -o pironman5 -g pironman5 /var/log/pironman5
  python3 -m venv --system-site-packages "$PM/venv"
  "$VENV" "$INST/debian/python-check.py" baseline "$BACKUP/python-check-before.json"
  "$VENV" -m pip install setuptools wheel build requests psutil pyudev argcomplete Pillow smbus2 evdev 'rpi.lgpio>=0.6' adafruit-circuitpython-neopixel-spi adafruit_platformdetect 'Adafruit-Blinka==9.2.0' adafruit-circuitpython-typing 'Adafruit-PureIO>=1.1.7' 'pyftdi>=0.40.0'
  "$VENV" "$INST/create-icons.py" "$BACKUP/staging/pm_auto/pm_auto/assets/icons"
  "$VENV" -m pip install --no-build-isolation --no-deps "$BACKUP/staging/pironman5" "$BACKUP/staging/pm_auto" "$BACKUP/staging/sf_rpi_status"
 else
  # The failed 0.3.2 installation already built the exact pinned wheels.
  # Reuse only verified versions and patches; a clean venv provides the OS-only baseline.
  version_check
  verify_patches
  /usr/bin/python3 -m venv --system-site-packages "$BACKUP/baseline-venv"
  "$BACKUP/baseline-venv/bin/python3" "$INST/debian/python-check.py" baseline "$BACKUP/python-check-before.json"
  echo "Vorhandene Python-Umgebung wird weiterverwendet."
 fi
 "$VENV" -c 'from PIL import ImageFont; [ImageFont.truetype("/usr/share/fonts/truetype/dejavu/"+f,14) for f in ("DejaVuSans.ttf","DejaVuSansMono.ttf")]'
 "$VENV" "$INST/debian/python-check.py" verify "$BACKUP/python-check-before.json"
 "$VENV" -m pip freeze --all > "$BACKUP/python-packages.txt"
 version_check
 verify_patches
 "$VENV" -c 'from importlib.metadata import distributions; assert not any(d.metadata.get("Name","").lower().replace("-","_")=="pm_dashboard" for d in distributions())'

 if [[ "$mode" = update ]]; then
  validate_config "$CONF"
  # Preserve configuration, ACLs, network, boot configuration and runtime states.
  cp -a "$CONF" "$BACKUP/config.json"
  cp -a /etc/pironman5-control "$BACKUP/network"
  mkdir "$BACKUP/previous-files"
  changed=0
  restart_pm=0; restart_api=0; restart_fan=0; restart_socket=0
  update_file(){
   local src=$1 dest=$2
   if ! cmp -s "$src" "$dest"; then
    cp -a "$dest" "$BACKUP/previous-files/$(basename "$dest")"
    install -m 0644 "$src" "$dest"
    changed=1
    case "$dest" in
     "$UNIT/pironman5.service") restart_pm=1 ;;
     "$APP/app.py"|"$UNIT/pironman5-control.service") restart_api=1 ;;
     "$FAN/daemon.py"|"$UNIT/pironman5-fan-control.service") restart_fan=1 ;;
     "$UNIT/pironman5-fan-control.socket") restart_socket=1 ;;
    esac
   fi
  }
  update_file "$DASH/app.py" "$APP/app.py"
  update_file "$DASH/index.html" "$APP/index.html"
  update_file "$DASH/daemon.py" "$FAN/daemon.py"
  update_file "$INST/pironman5.service" "$UNIT/pironman5.service"
  for name in pironman5-control.service pironman5-fan-control.service pironman5-fan-control.socket; do
   update_file "$DASH/$name" "$UNIT/$name"
  done
  if [[ "$changed" = 1 ]]; then
   systemctl daemon-reload
   echo "Nur geänderte Programmdateien aktualisiert."
  else
   echo "Programmdateien bereits aktuell. Keine Hardwarekonfiguration geändert."
  fi
  bash "$INST/debian/start-services.sh" "$restart_pm" "$restart_api" "$restart_fan" "$restart_socket"
  exit 0
 fi
 # Factory settings are generated with the vendor's pure config function before starting hardware.
 printf base > "$PM/.variant"
 touch "$PM/.no_dashboard"
 SF_APP_HOME="$PM" "$VENV" "$INST/create-config.py" "$CONF"
 chown pironman5:pironman5 "$CONF"
 validate_config "$CONF"
 # Only the physical button shutdown command, no unrestricted systemctl permissions.
 printf '%s\n' 'pironman5 ALL=(root) NOPASSWD: /usr/bin/systemctl poweroff -i' > "$BACKUP/pironman5.sudoers"
 /usr/sbin/visudo -cf "$BACKUP/pironman5.sudoers"
 install -m 0440 "$BACKUP/pironman5.sudoers" /etc/sudoers.d/pironman5
 ln -s "$PM/venv/bin/pironman5" /usr/local/bin/pironman5
 printf '%s\n' i2c-dev > /etc/modules-load.d/pironman5-local.conf
 # Use the OS overlay; do not copy, overwrite or distribute firmware blobs.
 # Keep existing board filters and boot settings, append a new explicit all-board block.

 # Set up restricted dashboard before reboot; do not touch live fan thresholds.
 groupadd --system pironman-control
 useradd --system --gid pironman-control --no-create-home --shell /usr/sbin/nologin pironman-control
 setfacl -m u:pironman-control:rw "$CONF"
 runuser -u pironman-control -- test -w "$CONF"
 install -d -m 0755 "$APP" "$FAN" /etc/pironman5-control
 install -m 0644 "$DASH/app.py" "$DASH/index.html" "$APP/"
 install -m 0644 "$DASH/daemon.py" "$FAN/"
 printf 'PIRONMAN_LAN=%s\nPIRONMAN_HOSTS=%s\n' "$lan" "$host" > /etc/pironman5-control/network.conf
 chmod 0644 /etc/pironman5-control/network.conf
 install -m 0644 "$INST/pironman5.service" "$DASH/pironman5-control.service" "$DASH/pironman5-fan-control.service" "$DASH/pironman5-fan-control.socket" "$UNIT/"
 printf '\n[all]\n# Pironman5 local installer\ndtoverlay=sunfounder-pironman5\n' >> /boot/firmware/config.txt
 systemctl daemon-reload
 systemctl enable pironman5.service pironman5-control.service pironman5-fan-control.socket pironman5-fan-control.service
 echo "Systemdienste installiert; keine automatische Änderung der CPU-Lüfterkurve."
 bash "$INST/debian/start-services.sh" 0 0 0 0
