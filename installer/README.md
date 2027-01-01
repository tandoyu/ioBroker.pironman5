# Hardware-Ersteinrichtung (0.4.0, experimentell)

Nur auf gesicherter Test-SD: Raspberry Pi 5 mit Pironman 5 Standard,
64-Bit Raspberry Pi OS Trixie und installiertem ioBroker. Andere Laufwerke dürfen vorhanden und unabhängig genutzt werden. Die Installationspfade müssen auf der Test-SD liegen. Das Systemoverlay
/boot/firmware/overlays/sunfounder-pironman5.dtbo muss vorhanden sein.
Das vorhandene Systemoverlay wird weder ersetzt noch kopiert.

1. Adapter aus dem neuen öffentlichen GitHub-Repository installieren.
2. Die aktivierte Instanz prüft und installiert die Hardware automatisch.
3. Status in pironman5.0.info.setupStatus prüfen.
4. Dienste starten automatisch bei verfügbaren I2C/SPI-Geräten. Nur bei fehlenden Schnittstellen kontrolliert neu starten; bei Dienststartfehler erst das Log prüfen.
5. API-Verbindung, OLED, RGB, Lüfter und Dashboard prüfen.

Das Paket nutzt bestehende ioBroker-APT-Berechtigungen. Kein automatischer
Neustart, kein InfluxDB, kein Hersteller-Dashboard. Herstellerquellen
1.4.4 / 2.0.10 / 1.1.8 sind lokal archiviert. APT und pip laden weiterhin
benötigte Pakete, die nicht vollständig versions- oder hashfixiert sind.
Die OLED-Schriften stammen aus den OS-DejaVu-Paketen; die monochromen
Symbole entstehen aus eigenem Quellcode. Das Dashboard ist nur für ein
vertrauenswürdiges LAN und hat keine Nutzeranmeldung.

Bei Fehlschlag zuerst das Protokoll prüfen. Version 0.3.5 kann die
beobachtete unvollständige Installation vor Erstellung der Konfiguration
reparieren. Voraussetzung: bekannte Hardware-Paketversion, fehlgeschlagener
Status, unveränderte Python-Versionen und Patches sowie keine vorhandenen
Dienste oder Boot-Änderungen. Andere Teilinstallationen werden verweigert.
Ein vollständiger Stand 0.3.2–0.3.5 kann Programmdateien aktualisieren, ohne
Konfiguration oder Laufzeitdaten zu überschreiben. Gleiche Version: keine
Änderungen. Adapter-Update über GitHub, Hardware-Update automatisch nach Vorprüfung.
Log: /var/log/pironman5-hardware-install.log.
Sicherungen und Paketliste: /var/backups/pironman5-komplett.*.
Kein automatisches Rollback, keine unbekannte Hardwareinstallation überschreiben. Rückkehr durch Wiederherstellung des gesicherten SD-Images.
Die manuelle RuntimeDirectory-Korrektur und OLED-Seitenauswahl liefen auf dem Test-Pi. Der automatische Dienststart und das 0.3.5-Update müssen noch auf Hardware getestet werden.

Paket aus diesem Quellbaum ohne Root erstellen:
`bash installer/debian/build.sh`.
Lizenzen: siehe LICENSE, NOTICE.md und vendor/README.md.

Ab 0.4.0 überwacht der Dienst pironman5-cleanup.timer die vollständige Adapterentfernung. Details, Sicherheitsgrenzen und Testablauf stehen im Haupt-README.
