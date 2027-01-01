# 0.4.3 – faster host object checks

- Group host object lookups into one ordered CLI listing where recognized; fall back to exact lookups on ambiguous output.
- Preserve the original exact final verification in the package removal script and all APT, backup and confirmation safeguards.
- Hardware timing of the new grouped lookup remains to be verified on the test Pi.

# 0.4.2 – shorter removal confirmation delay

- Reduce recheck interval from five seconds to one second and minimum elapsed confirmation time from ten to two seconds.
- Keep three independent confirmations, final removal checks, safe APT plan, backups and all previous safeguards.
- 0.4.1 clean reinstall and automatic removal verified on the test Pi. New timing needs real-device validation.

# 0.4.1 – faster hardware removal

- Watch npm package directory changes via systemd path unit; retain a 60-second fallback timer.
- Confirm removal three times, at least ten seconds apart in total, with five-second rechecks while deletion is pending. Other safeguards unchanged.
- 0.4.0 automatic hardware removal verified on the test Pi. New timing still requires device test.

# 0.4.0 – automatic hardware removal

- Host-local deletion watcher verifies complete adapter removal; never removes hardware for instance deletion or updates.
- Managed hardware purge backs up settings, preserves shared packages and deletes only known local installation files. No forced reboot.
- Hardware package 0.4.0; real-device removal test pending.

# 0.3.9 – automatic hardware setup and health checks

- On enabled instance startup, automatically classify fresh, known update, early repair, current and blocked hardware states. Preserve existing preflight and APT safeguards.
- Monitor managed services and local API, attempt targeted recovery only on a known managed layout and with existing sudo permissions. No automatic reboot or repeated package installation.
- Replace installation button with read-only live hardware status. Hardware package remains 0.3.5; RGB picker unchanged.

# 0.3.8 – automatic RGB picker synchronization

- Load confirmed RGB color on opening and update the picker automatically when the confirmed hardware color changes. Remove the manual reload action.
- Preserve an edited draft while the hardware color is unchanged; explicit Apply remains required.
- Hardware package remains 0.3.5.

# 0.3.7 – RGB readback and simpler setup

- Show current RGB state in a read-only input and request the actual API color on opening the picker. Add a reload action for the draft.
- Remove the additional setup checkbox; explicit administrator button click still required, technical preflight unchanged.
- Hardware package remains 0.3.5.

# 0.3.6 – RGB controls

- Add an RGB preset selector and free color picker in instance settings; preserve direct HEX control and read back API settings.
- Keep hardware package at 0.3.5 to avoid unnecessary privileged reinstalls.

# 0.3.5 – experimental live startup and OLED page selection

- Add a writable `oled.page` dropdown; retain `oled.pages` for multi-page lists.
- Fresh configuration defaults to overview and no OLED sleep timeout; preserve existing config on update.
- Use a dedicated writable systemd runtime directory for lgpio.
- Start managed services when hardware interfaces are present; restart only changed services on updates and check service stability and local API. No automatic reboot.
- Remove global NVMe usage restriction and confirmation; retain SD system and managed-path checks.
- Support updates from 0.3.4 and separate API/start/reboot status. Real-hardware validation pending.

# 0.3.4 – experimental repair and updates

- Detect fresh, verified early failure, completed older package and current package.
- Resume the observed 0.3.2 failure, retaining the pinned Python environment; compare against an OS-only baseline.
- Permit APT to upgrade only the bundled hardware package; reject unrelated upgrades, removals and pending configurations.
- Preserve existing config, schedules, runtime state and boot settings when updating known managed program files.
- Keep confirmation and SD/NVMe checks. Refuse unknown or later partial layouts. Real Pi repair and update still require validation.

# 0.3.3 – experimental public test

- Fix Python dependency validation on Raspberry Pi OS with system-site-packages: log pre-existing unrelated conflicts and fail on new conflicts or broken Pironman dependencies.
- GitHub adapter installation and configuration screen verified on Pi 5; hardware setup must be retested on a clean SD.

# 0.3.2 – experimental public test

- GPL-2.0-only project license and third-party notices.
- Source-only vendor snapshots; no vendor font, icon, logo or DTBO binaries.
- Use OS overlay; use DejaVu system fonts; generate original OLED icons.
- Preserves 0.3.1 SD/NVMe safety guard.

# 0.3.1 – private test

- Permit physically installed, unused NVMe on SD test systems.
- Refuse NVMe mounts, swap and active stacked block devices.
- No changes to EEPROM boot order.

# 0.3.0 – private test

- Bundled ARM64 hardware package with confirmed setup in ioBroker admin.
- Fresh SD-only guard, APT simulation and status datapoint.
- No automatic reboot or hardware upgrades.

# Changelog

## 0.2.0
- Four-stage CPU fan curve with bounded temperature adjustments.
- Separate OLED and RGB schedules with desired and reported states.
- Existing object IDs preserved; old API supported.
- Local bridge tested with simulated hardware.

## 0.1.0
- First local bridge for Pironman 5 controls and telemetry.

## Systeminstaller 0.2 (privater Teststand, Adapter weiter 0.2.0)

- Archivierte SunFounder-Quellen: 1.4.4, 2.0.10, sf_rpi_status 1.1.8.
- Lokale Installation ohne Hersteller-Dashboard und InfluxDB1.
- Automatische Grundkonfiguration; OLED-Korrekturen anhand exakter Hashes.
- Erstinstallation nur auf separatem SD-Testsystem; Hardwaretests ausstehend.
