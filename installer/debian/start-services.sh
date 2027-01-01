#!/bin/bash
# Start only the managed services, never reboot or edit boot overlays at runtime.
set -euo pipefail
export LC_ALL=C
result=/var/lib/pironman5-hardware/start-result
pm=pironman5.service
api=pironman5-control.service
fan=pironman5-fan-control.service
sock=pironman5-fan-control.socket
finish(){ printf '%s\n' "$1" > "$result"; echo "$2"; exit 0; }
failed(){ finish ready-start-error "Dienststart fehlgeschlagen: $1. journalctl für die Pironman-Dienste prüfen."; }
restart_pm=$1; restart_api=$2; restart_fan=$3; restart_socket=$4
# Hardware interfaces must exist already. Do not manipulate live overlays or GPIO pin mappings.
if [[ ! -c /dev/i2c-1 || ! -c /dev/spidev0.0 ]]; then
 finish ready-reboot 'I2C/SPI noch nicht verfügbar. Kontrollierter Neustart erforderlich.'
fi
for dev in /dev/i2c-1 /dev/spidev0.0; do
 if ! runuser -u pironman5 -- test -r "$dev" || ! runuser -u pironman5 -- test -w "$dev"; then failed "Zugriff auf $dev"; fi
done
start_one(){
 local unit=$1 restart=$2
 if [[ "$restart" = 1 ]]; then systemctl restart "$unit" || failed "$unit"; else systemctl start "$unit" || failed "$unit"; fi
}
if [[ "$restart_socket" = 1 ]]; then
 systemctl stop "$fan" || failed "$fan"
 start_one "$sock" 1
else
 start_one "$sock" 0
fi
start_one "$pm" "$restart_pm"
start_one "$fan" "$restart_fan"
start_one "$api" "$restart_api"
# Check that the services remain active and the hardware process does not crash/restart.
first=$(systemctl show -p MainPID -p NRestarts "$pm") || failed "$pm"
for attempt in {1..3}; do
 sleep 3
 for unit in "$pm" "$fan" "$sock" "$api"; do systemctl is-active --quiet "$unit" || failed "$unit"; done
 current=$(systemctl show -p MainPID -p NRestarts "$pm") || failed "$pm"
 [[ "$current" = "$first" && "$current" =~ MainPID=[1-9][0-9]* ]] || failed "$pm (instabil)"
done
if ! curl --noproxy '*' -fsS --max-time 5 http://127.0.0.1:8095/api/status | /usr/bin/python3 -c 'import json,sys; d=json.load(sys.stdin); assert isinstance(d["config"],dict) and isinstance(d["sensors"],dict)'; then
 failed 'lokale API auf Port 8095'
fi
finish ready-live 'Hardwaredienste aktiv und API erreichbar; kein Neustart erforderlich.'
