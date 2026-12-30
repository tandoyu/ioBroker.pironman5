# Local manufacturer source snapshots

These GPL v2 Python source snapshots are derived from the previously
supplied manufacturer archives. Original Python files, LICENSE, README
and Python build metadata are preserved. Other files are deliberately
omitted, including precompiled DTBOs, fonts, icons, logos, skill bundles
and unneeded installer scripts. No changing SunFounder Git branch is
downloaded at installation time.

| Component | Version / known origin | Upstream |
|---|---|---|
| pironman5 | 1.4.4 (6cafa91) | https://github.com/sunfounder/pironman5 |
| pm_auto | 2.0.10 (f3aadd8) | https://github.com/sunfounder/pm_auto |
| sf_rpi_status | 1.1.8 (snapshot) | https://github.com/sunfounder/sf_rpi_status |

All three include the upstream GPL v2 license. The separate Adafruit
MIT notice in the SSD1306 source is retained. The installer framework
is not required and is not included.

Changes by Pironman5 Control project, 2026-12-30:
- Source-only repackaging, without third-party binary assets.
- OLED changes listed verbatim in installer/oled-patches.json are applied
  to a staging copy and individually verified with SHA-256 before/after.
- Font paths point to separately installed DejaVu packages rather than
  redistributing font files. New original OLED pictograms are generated
  by installer/create-icons.py, not traced from the upstream icons.
- The already installed OS overlay is used instead of copying a DTBO.

The entire corresponding source for the distributed local hardware
package, including build scripts and patches, is available in this repository
and included inside the Debian package. Runtime third-party dependencies
are separately retrieved via APT and pip.
