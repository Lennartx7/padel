# Padel-Saison

## Tech-Stack
Stufe 1 (statische Seite): HTML, CSS, JavaScript ohne Framework und ohne Build, Hosting GitHub Pages aus `docs/` (Lennarts Wunsch statt Vercel).

| Schicht | Werkzeug |
|---|---|
| Seite | `docs/index.html`, seit 12.12.2026 direkt hier bearbeitet (Quelle). |
| Daten | `docs/data.json` |
| Speichern | `docs/gh-loader.js` ersetzt `window.claude`: liest `data.json`, schreibt per GitHub-API mit einem Fine-grained Token (nur dieses Repo, Contents read/write) aus localStorage `padel-gh-token` |
| Wiederherstellen | `docs/restore.js`, Sicherung und Rückkehr zu alten Ständen |
| 3D | three.js r128 lokal in `docs/vendor/` |

Verboten: Token im Code, Skripte von fremden Servern (der Token liegt im localStorage).

## Arbeitsweise
`docs/index.html` direkt bearbeiten, `docs/data.json` dabei nie anfassen (dort trägt Lennart über die App ein). `gh-loader.js` im Hauptordner ist die Quelle.

Nach jeder Programmänderung `node scripts/version.cjs`, dann `node --test tests/*.test.cjs` ausführen. Das Skript kopiert den Loader nach `docs/`, übernimmt `data.json` als Ersatzdaten in `index.html` und erhöht die App-Version, ohne die geöffnete Apps die neue Fassung nicht laden. Alle geänderten Dateien samt `docs/version.txt` gemeinsam veröffentlichen. Reine Ergebnisänderungen brauchen das nicht.

Animationen laufen auf Lennarts Wunsch immer, auch bei „Bewegung reduzieren“.

Test: `docs/` mit `python3 -m http.server` ausliefern, mit Playwright bei 375 und 390 px alle Ansichten und Reiter durchklicken, `api.github.com` per `page.route` mocken und für den Besitzermodus `padel-gh-token` in localStorage setzen.
