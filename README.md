# ioBroker.pironman5

Experimental open-source test · Version 0.4.3

Unofficial ioBroker adapter for the SunFounder Pironman 5 enclosure.
Communicates with a separate local control service via HTTP on
`127.0.0.1:8095`. Normal operation does not require sudo or direct GPIO access. On enabled instance startup, automatic initial setup installs the bundled Debian package if absent and verified safe. Existing package-manager permissions are required; no new sudo permissions are granted.

**Status:** adapter and API tested with simulated hardware; installation
and real hardware validation are still in progress. This test snapshot
includes the experimental hardware installer and the archived manufacturer
sources; see installer/README.md.

## Features
- CPU and NVMe temperature, CPU fan RPM and RAM usage
- Enclosure fan mode
- CPU fan temperature curve (four stages; safe validated bounds;
  PWM and hysteresis read-only)
- OLED brightness, orientation, pages and sleep timeout
- RGB colour, brightness, speed and effects
- Independent OLED and RGB on/off schedules
- ioBroker quick-access link to the dashboard

## Voraussetzungen / Requirements
- Linux, ioBroker js-controller >= 7, Node.js >= 22
- Real hardware: Raspberry Pi 5 and Pironman 5 (base); Trixie is the
  first test platform
- Local Pironman5 Control API; separate experimental installer in installer/

## Installation / Entwicklung
Version 0.4.3 ist eine experimentelle Open-Source-Testfassung. Die aktivierte Instanz
prüft beim Start automatisch den Hardwarezustand. Auf einer gesicherten Test-SD
(Raspberry Pi 5 mit Pironman 5 Standard, Trixie ARM64 und frischer ioBroker-Basis)
wird die Erstinstallation bei bestandener Vorprüfung automatisch gestartet.
Die Installation des Adapters allein (ohne aktivierte Instanz) startet keine Hardwareinstallation.
Bekannte Hardware-Paketstände werden bei Bedarf aktualisiert oder nach einer sicheren
Vorprüfung repariert. Unbekannte oder nicht unterstützte Layouts werden verweigert.
Ein bereits aktueller Stand wird nicht erneut installiert.
Die Instanzeinstellungen zeigen den live aktualisierten Status (`info.setupStatus`)
anstelle der bisherigen Installationsschaltfläche. Die Gehäusevariante kann nicht
zuverlässig automatisch erkannt werden; installiere den Adapter nur auf der genannten Hardware.
Bei fehlenden I2C/SPI-Geräten wird kein Live-Overlay geladen; falls nach Erstinstallation
notwendig, wird ein manueller Neustart gemeldet. Kein automatischer Neustart.
Die Dienste werden alle 15 Sekunden überprüft; bei einem Ausfall wird ein gezielter
Start bzw. einmaliger API-Neustart nach sicherer Vorprüfung versucht. Dafür sind
bereits vorhandene Berechtigungen für genau diese systemctl-Kommandos nötig.
Keine neuen sudo-Regeln; bei fehlender Berechtigung oder dauerhaftem Fehler wird
der Grund gemeldet. Pro Adapterstart höchstens ein Paketinstallationsversuch;
pro anhaltendem Dienstausfall höchstens ein Reparaturversuch. Nach einer fehlgeschlagenen
Paketinstallation bitte das Protokoll prüfen, bevor die Instanz neu gestartet wird.
Keine Freigabe des Dashboards ins Internet.

GitHub-Installation aus dem neuen, sauberen Repository: https://github.com/tandoyu/ioBroker.pironman5 . Nur auf dem gesicherten Testsystem. Das bisherige private Repository mit Altständen darf nicht öffentlich gemacht werden.

## Tests
Run `npm test` from the repository root. The optional HTTP integration
test needs the simulator. In two separate terminals, without sudo:

```bash
PIRONMAN_TEST_PORT=18095 python3 test/simulator.py
```

```bash
MOCK_PORT=18095 npm test
```

The simulator binds only localhost and uses temporary configuration files.
It does not operate real hardware. The Debian package contains the dashboard; npm installation alone does not start any hardware services.

## Data points

`rgb.color_preset` selects named standard colors; `custom` indicates a custom color (use the color picker in instance settings to set it). `rgb.color` remains writable as #RRGGBB. Both synchronize from the same API. Choosing a color does not change brightness, enable or effect. The RGB color picker is an explicit Apply action, not persistent adapter configuration.

Adapter 0.4.3 includes hardware package 0.4.3; known 0.3.5 and 0.4.0–0.4.2 installations update automatically.
Commands from ioBroker must be written with `ack=false`. The bridge
polls every five seconds and reads back settings before acknowledging.
`info.connection` indicates the local API connection, not proof of
physical hardware operation. `oled.enabled` and `rgb.enabled` represent
the manual desired state; `actual_enabled` is the state reported by the
service (not an independent hardware sensor).

`oled.page` provides a single-page dropdown; selecting it writes a one-element list. `oled.pages` remains available for multi-page lists, e.g. `["mix","disk"]`. Its first entry is reported by `oled.page`, not a physical page sensor. Manufacturer page changes are event-driven, not automatic.
Temperature trip thresholds must be at least 2 °C apart and use
0.5 °C increments. Stage temperatures may not exceed 50/60/67.5/75 °C.
Avoid editing the same settings concurrently from the dashboard and
ioBroker.

## Project structure
- `admin/`: adapter icon
- `main.js`: ioBroker bridge
- `dashboard/`: local control API, UI and restricted fan-service sources
- `installer/`: installation work in progress
- `test/`: automated tests and local simulator

No personal configuration, credentials or device backups belong here.
GPL-2.0-only; siehe LICENSE, NOTICE.md und vendor/README.md. Herstellerquellen ohne Original-Binärassets; freie Systemfonts und neu gezeichnete OLED-Symbole.

## Experimental package
The included ARM64 Debian package is created with
`bash installer/debian/build.sh` (no root required). It includes vendor
snapshots with versions 1.4.4 / 2.0.10 / 1.1.8. No live SunFounder
Git branch is downloaded. Debian and Python dependencies still need
repositories and are not all version-pinned. The network must be trusted.
The installer compares Python dependency diagnostics before and after installation. Pre-existing unrelated conflicts are logged; new conflicts abort setup. Dependencies of the Pironman runtime are also checked separately.
The package does not automatically reboot or provide complete rollback.
0.3.4 supports repair of the observed 0.3.2/0.3.3 failure before config,
services or boot changes, using the existing verified Python environment.
A completed 0.3.2–0.3.5 installation can update the managed program files
without resetting configuration, schedules, runtime states or boot settings.
Changed services are restarted individually; identical installed versions are a no-op. Unknown or partially changed layouts
are refused. From adapter 0.3.9, hardware installation/update is handled automatically on enabled instance startup after preflight. 
On failure check `/var/log/pironman5-hardware-install.log` and do not retry
blindly. The backed-up SD image remains the rollback option.
On the Pi 5, GitHub installation, repair to 0.3.4, OLED page control and a manual live service start with a runtime directory were verified. The automated 0.3.9 first installation and service recovery still require real hardware validation.
The OS-provided DTBO is required (never copied or replaced). Only the clean public source tree is intended for public testing. The archived private Git history must stay private.

Kein globaler NVMe-Test mehr: Andere Datenträger dürfen eingebaut und anderweitig genutzt werden. Die Vorprüfung verlangt weiterhin SD als Root- und Bootpartition sowie für die geprüften Installationspfade. Keine Partitionierung, Formatierung, Mount-Aktionen oder Änderung der EEPROM-Bootreihenfolge. NVMe als Systemlaufwerk ist in dieser Testfassung noch nicht freigegeben.

### RGB-Farbwähler
Der aktuelle Farbcode wird separat angezeigt. Der freie Farbwähler folgt automatisch dem bestätigten Datenpunkt rgb.color, auch nach Änderungen der Standardfarbe oder von außen. Ein eigener Entwurf bleibt bei unveränderter Hardwarefarbe erhalten. „Farbe übernehmen“ schreibt den Entwurf zur Hardware. Der Farbwähler benötigt eine autorisierte Verbindung zum ioBroker-Admin; bei fehlender Verbindung werden keine Farben geschrieben. 

## Automatische Deinstallation (0.4.3)

Nur „Adapter löschen“ (vollständige Entfernung), nicht Instanz löschen, Stoppen oder Update. Eine lokale systemd-Pfadüberwachung mit zusätzlichem 60-Sekunden-Timer als Rückfallebene prüft als ioBroker-Benutzer, ob der zuvor installierte Adapter aus der lokalen Host-Datenbank, dem npm-Manifest und dem Paketverzeichnis verschwunden ist. Bei einem Löschverdacht wird laufend nach einer Sekunde erneut geprüft. Drei erfolgreich abgeschlossene Prüfungen über mindestens zwei Sekunden sind erforderlich. Die Host-Objekte werden gebündelt abgefragt; ungewohnte Listen oder fehlende Kontrollobjekte lösen die exakte Einzelprüfung aus. Unmittelbar vor den Systemänderungen bleibt die bisherige exakte Host-/Adapter-/Host-Abfrage bestehen. CLI-Laufzeiten und APT verlängern die Gesamtdauer. Bei unklarer Datenbank, fehlender Berechtigung oder unbekanntem Layout wird nicht gelöscht. Es werden ausschließlich das eigene Debian-Paket, dessen Dienste, eigene Dateien und Benutzer sowie der exakt erkannte eigene Boot-Konfigurationsblock entfernt. Gemeinsame Linux-Pakete, ioBroker und Sicherungen bleiben erhalten. Aktuelle Einstellungen werden unter /var/backups/pironman5-removal.* gesichert. Kein automatischer Neustart; bereits beim Boot geladenes Overlay bleibt bis zum nächsten normalen Neustart aktiv.

Vor dem ersten Löschtest Timer prüfen: `systemctl is-active pironman5-cleanup.timer`, Log: `sudo journalctl -u pironman5-cleanup.service -n 25 --no-pager` (muss eine erkannte Installation melden). Die vorhandene Berechtigung für `/usr/bin/apt-get -y --no-auto-remove purge pironman5-control-hardware` ist erforderlich. Die vollständige Deinstallation wurde mit 0.4.0 und 0.4.1 auf dem Test-Pi erfolgreich bestätigt; auch die automatische Neuinstallation von 0.4.1 war erfolgreich. Die Deinstallation von 0.4.2 wurde auf dem Pi in ca. 40 Sekunden gemessen. Die Sammelabfrage von 0.4.3 muss noch auf dem Pi getestet werden. Zusätzlich muss pironman5-cleanup.path aktiv sein.
