# Padel-Saison

Tabelle, Matchdays und Statistiken für unsere Padel-Runde.

App: https://lennartx7.github.io/padel/

Zum Homebildschirm hinzufügen: Link im Handy-Browser öffnen, dann auf dem iPhone in Safari Teilen und „Zum Home-Bildschirm“ wählen, auf Android im Chrome-Menü „Zum Startbildschirm hinzufügen“.

Ergebnisse trägt nur Lennart ein. Die App speichert sie in `docs/data.json`.

## App-Version aktualisieren

Nach Änderungen am Programm `node scripts/version.cjs` und dann `node --test tests/*.test.cjs` ausführen. Das Skript kopiert den Loader aus dem Hauptordner, aktualisiert die Dateiverweise und schreibt die Versionskennung. Alle geänderten Dateien gemeinsam veröffentlichen. Bei reinen Ergebnisänderungen in `docs/data.json` entfällt dieser Schritt.

© 2026 Lennartx7. Alle Rechte vorbehalten, siehe [LICENSE](LICENSE). Kopieren, Weitergeben oder Veröffentlichen nur mit Erlaubnis.
