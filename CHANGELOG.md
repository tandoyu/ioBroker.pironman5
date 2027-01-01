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
