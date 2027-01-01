#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export LC_ALL=C
mkdir -p hardware
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
payload="$stage/usr/share/pironman5-control-hardware"
mkdir -p "$stage/DEBIAN" "$payload"
find dashboard installer vendor -type f -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
cp -a dashboard installer vendor SHA256SUMS LICENSE NOTICE.md "$payload/"
mkdir -p "$stage/usr/share/doc/pironman5-control-hardware"
cp LICENSE "$stage/usr/share/doc/pironman5-control-hardware/copyright"
cp NOTICE.md "$stage/usr/share/doc/pironman5-control-hardware/NOTICE.md"
cat > "$stage/DEBIAN/control" <<'CONTROL'
Package: pironman5-control-hardware
Version: 0.3.4
Architecture: arm64
Maintainer: Pironman5 Control project
Depends: python3-venv, python3-pip, python3-dev, python3-setuptools, liblgpio-dev, python3-lgpio, python3-gpiozero, libjpeg-dev, libfreetype6-dev, libopenjp2-7, build-essential, i2c-tools, acl, curl, iproute2, sudo, adduser, ca-certificates, fonts-dejavu-core, fonts-dejavu-mono
Description: Experimental local Pironman 5 hardware services
 Experimental SD-card installation test for Raspberry Pi 5.
CONTROL
cp installer/debian/preflight.sh "$stage/DEBIAN/preinst"
sed -i '4i case "${1:-}" in install) ;; upgrade) case "${2:-}" in 0.3.2|0.3.3|0.3.4) ;; *) echo "Nicht unterstützte Hardware-Vorversion."; exit 1;; esac ;; *) exit 1;; esac; set -- auto' "$stage/DEBIAN/preinst"
cat > "$stage/DEBIAN/postinst" <<'POST'
#!/bin/bash
set -euo pipefail
[[ "${1:-}" = configure ]] || exit 0
export DEBIAN_FRONTEND=noninteractive
dir=/var/lib/pironman5-hardware
install -d -m 0755 "$dir"
log=/var/log/pironman5-hardware-install.log
touch "$log"
chmod 0644 "$log"
installer=/usr/share/pironman5-control-hardware/installer/debian
mode=$(/bin/bash "$installer/preflight.sh" auto 2>>"$log")
printf 'Installationsmodus: %s\n' "$mode" >> "$log"
printf 'installing\n' > "$dir/status"
chmod 0644 "$dir/status"
if /bin/bash "$installer/setup.sh" "$mode" >> "$log" 2>&1; then
  # Only keep the previous boot marker when a complete update changed no files.
  if [[ "$mode" != update || "$(cat "$dir/update-changed" 2>/dev/null || true)" != 0 || ! -s "$dir/boot-id" ]]; then
    cat /proc/sys/kernel/random/boot_id > "$dir/boot-id"
  fi
  chmod 0644 "$dir/boot-id"
  printf '0.3.4\n' > "$dir/version"
  chmod 0644 "$dir/version"
  printf 'ready-reboot\n' > "$dir/status"
else
  printf 'failed\n' > "$dir/status"
  echo "Hardwareinstallation fehlgeschlagen: $log" >&2
  exit 1
fi
POST
cat > "$stage/DEBIAN/prerm" <<'PRERM'
#!/bin/bash
set -e
if [ "${1:-}" = remove ]; then
 systemctl disable --now pironman5-control.service pironman5-fan-control.socket pironman5-fan-control.service pironman5.service
fi
PRERM
chmod 0755 "$stage/DEBIAN/"{preinst,postinst,prerm}
find "$stage" -type d -exec chmod 0755 {} +
dpkg-deb --root-owner-group --build "$stage" hardware/pironman5-control-hardware_0.3.4_arm64.deb
(cd hardware && sha256sum pironman5-control-hardware_0.3.4_arm64.deb > SHA256SUMS)
