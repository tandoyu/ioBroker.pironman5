#!/bin/bash
# Called only by the managed Debian package's prerm on removal, never on update.
set -euo pipefail
export LC_ALL=C
die(){ echo "Pironman5 removal: $*" >&2; exit 1; }
[[ "$(id -u)" = 0 ]] || die 'Root required.'
DIR=/usr/share/pironman5-control-hardware
cd "$DIR"
# Do not run ioBroker's user-writable executable as root. Recheck deletion as iobroker.
runuser -u iobroker -- /usr/bin/python3 -I -B "$DIR/installer/debian/cleanup-watch.py" --check-removed || die 'Adapter removal not confirmed; no hardware changes.'
# Refuse unfamiliar/partial layouts, mount changes and modified boot overlay.
bash "$DIR/installer/debian/preflight.sh" update >/dev/null
state=/var/lib/pironman5-hardware
[[ "$(cat "$state/status")" =~ ^ready-(live|reboot|start-error)$ ]] || die 'Unknown installation state.'
[[ "$(cat "$state/version")"  = 0.4.3 ]] || die 'Unknown hardware version.'
same(){ [[ -f "$1" && ! -L "$1" ]] && cmp -s "$1" "$2" || die "Unexpected or modified file: $1"; }
same /opt/pironman5-control/app.py "$DIR/dashboard/app.py"
same /opt/pironman5-control/index.html "$DIR/dashboard/index.html"
same /usr/local/lib/pironman5-fan-control/daemon.py "$DIR/dashboard/daemon.py"
same /etc/systemd/system/pironman5.service "$DIR/installer/pironman5.service"
for unit in pironman5-control.service pironman5-fan-control.service pironman5-fan-control.socket; do
 same "/etc/systemd/system/$unit" "$DIR/dashboard/$unit"
done
[[ "$(cat /etc/modules-load.d/pironman5-local.conf)" = i2c-dev ]] || die 'Unexpected module configuration.'
[[ "$(cat /etc/sudoers.d/pironman5)" = 'pironman5 ALL=(root) NOPASSWD: /usr/bin/systemctl poweroff -i' ]] || die 'Unexpected sudoers configuration.'
# Check boot block without writing it.
/usr/bin/python3 -I -B "$DIR/installer/debian/cleanup-boot.py" --check
dirs=(/opt/pironman5 /opt/pironman5-control /usr/local/lib/pironman5-fan-control /etc/pironman5-control /var/lib/pironman5-control /var/lib/pironman5-fan-control /var/log/pironman5 /var/lib/pironman5-hardware /var/lib/pironman5-cleanup)
# No symlink roots or nested mountpoints may be removed.
mounts=$(findmnt -rn -o TARGET)
for d in "${dirs[@]}"; do
 [[ ! -L "$d" ]] || die "Unexpected symlink: $d"
 [[ ! -e "$d" || -d "$d" ]] || die "Unexpected non-directory: $d"
 while IFS= read -r mount; do
  [[ "$mount" != "$d" && "$mount" != "$d/"* ]] || die "Mountpoint inside managed directory: $mount"
 done <<< "$mounts"
done
for user in pironman5 pironman-control; do
 members=$(getent group "$user" | cut -d: -f4)
 [[ -z "$members" || "$members" = "$user" ]] || die "Group $user has additional members."
done
# Back up the current settings (not the whole old boot image).
backup=$(mktemp -d /var/backups/pironman5-removal.XXXXXXXX)
chmod 0700 "$backup"
cp -a /boot/firmware/config.txt "$backup/boot-config.txt"
cp -a /opt/pironman5/config.json "$backup/config.json"
cp -a /etc/pironman5-control "$backup/network"
for d in /var/lib/pironman5-control /var/lib/pironman5-fan-control; do
 [[ ! -d "$d" ]] || cp -a "$d" "$backup/"
done
echo "Settings backup: $backup"
runuser -u iobroker -- /usr/bin/python3 -I -B "$DIR/installer/debian/cleanup-watch.py" --check-removed-exact || die 'Adapter restored during preflight.'
printf 'uninstalling\n' > "$state/status"
# Do not stop the running cleanup oneshot (it is the parent of APT); disable its timer and path trigger.
systemctl disable --now pironman5-cleanup.timer pironman5-cleanup.path
systemctl disable --now pironman5-control.service pironman5-fan-control.socket pironman5-fan-control.service pironman5.service
for user in pironman5 pironman-control; do
 if pgrep -u "$user" >/dev/null; then die "Other processes still using $user."; fi
done
/usr/bin/python3 -I -B "$DIR/installer/debian/cleanup-boot.py"
rm -- /usr/local/bin/pironman5 /etc/modules-load.d/pironman5-local.conf /etc/sudoers.d/pironman5
rm -- /etc/systemd/system/pironman5.service /etc/systemd/system/pironman5-control.service /etc/systemd/system/pironman5-fan-control.service /etc/systemd/system/pironman5-fan-control.socket
for d in "${dirs[@]}"; do
 [[ ! -e "$d" ]] || rm -rf --one-file-system -- "$d"
done
for user in pironman5 pironman-control; do
 userdel "$user"
 if getent group "$user" >/dev/null; then groupdel "$user"; fi
done
systemctl daemon-reload
echo 'Managed Pironman hardware removed. Shared dependencies and backups retained. No reboot; boot-overlay change takes effect on next normal boot.'
