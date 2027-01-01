# Hardware-Ersteinrichtung (0.3.4, experimentell)

Nur auf gesicherter Test-SD: Raspberry Pi 5 mit Pironman 5 Standard,
64-Bit Raspberry Pi OS Trixie und installiertem ioBroker. Produktive NVMe
darf eingebaut, aber nicht gemountet oder genutzt sein. Das Systemoverlay
/boot/firmware/overlays/sunfounder-pironman5.dtbo muss vorhanden sein.
Das vorhandene Systemoverlay wird weder ersetzt noch kopiert.

1. Adapter aus dem neuen öffentlichen GitHub-Repository installieren.
2. Instanzeinstellungen öffnen, Sicherheitsbestätigung lesen und aktivieren.
3. Hardware installieren anklicken; Status in pironman5.0.info.setupStatus.
4. Bei erfolgreicher Einrichtung den Pi kontrolliert neu starten.
5. API-Verbindung, OLED, RGB, Lüfter und Dashboard prüfen.

Das Paket nutzt bestehende ioBroker-APT-Berechtigungen. Kein automatischer
Neustart, kein InfluxDB, kein Hersteller-Dashboard. Herstellerquellen
1.4.4 / 2.0.10 / 1.1.8 sind lokal archiviert. APT und pip laden weiterhin
benötigte Pakete, die nicht vollständig versions- oder hashfixiert sind.
Die OLED-Schriften stammen aus den OS-DejaVu-Paketen; die monochromen
Symbole entstehen aus eigenem Quellcode. Das Dashboard ist nur für ein
vertrauenswürdiges LAN und hat keine Nutzeranmeldung.

Bei Fehlschlag zuerst das Protokoll prüfen. Version 0.3.4 kann die
beobachtete unvollständige Installation vor Erstellung der Konfiguration
reparieren. Voraussetzung: bekannte Hardware-Paketversion, fehlgeschlagener
Status, unveränderte Python-Versionen und Patches sowie keine vorhandenen
Dienste oder Boot-Änderungen. Andere Teilinstallationen werden verweigert.
Ein vollständiger älterer Stand kann Programmdateien aktualisieren, ohne
Konfiguration oder Laufzeitdaten zu überschreiben. Gleiche Version: keine
Änderungen. Adapter-Update über GitHub, Hardware-Update nach Bestätigung.
Log: /var/log/pironman5-hardware-install.log.
Sicherungen und Paketliste: /var/backups/pironman5-komplett.*.
Kein automatisches Rollback, keine unbekannte Hardwareinstallation überschreiben. Rückkehr durch Wiederherstellung des gesicherten SD-Images.
Ersttest auf Hardware noch ausstehend.

Paket aus diesem Quellbaum ohne Root erstellen:
`bash installer/debian/build.sh`.
Lizenzen: siehe LICENSE, NOTICE.md und vendor/README.md.
