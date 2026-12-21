# Padel-Saison

## Tech-Stack
Stufe 1 (statische Seite): HTML, CSS, JavaScript ohne Framework und ohne Build, Hosting GitHub Pages aus `docs/` (Lennarts Wunsch statt Vercel).

| Schicht | Werkzeug |
|---|---|
| Seite | `docs/index.html`, seit 12.12.2026 direkt hier bearbeitet (Quelle). |
| Daten | `docs/data.json` |
| Speichern | `docs/gh-loader.js` ersetzt `window.claude`: liest `data.json`, schreibt per GitHub-API mit einem Fine-grained Token (nur dieses Repo, Contents read/write) aus localStorage `padel-gh-token` |
| 3D | three.js r128 lokal in `docs/vendor/` |

Verboten: Token im Code, Skripte von fremden Servern (der Token liegt im localStorage).

## Arbeitsweise
`docs/index.html` direkt bearbeiten, `docs/data.json` dabei nie anfassen (dort trägt Lennart über die App ein). `gh-loader.js` im Hauptordner ist die Quelle, nach Änderungen nach `docs/` kopieren.

Test: `docs/` mit `python3 -m http.server` ausliefern, mit Playwright bei 375 und 390 px alle Ansichten und Reiter durchklicken, `api.github.com` per `page.route` mocken und für den Besitzermodus `padel-gh-token` in localStorage setzen.

Vor jeder App-Veröffentlichung nach dem Abgleich beider Loader `node scripts/version.cjs` und danach `node --test tests/*.test.cjs` ausführen. Die geänderten Dateien einschließlich `docs/version.txt` zusammen veröffentlichen. Reine Ergebnisänderungen brauchen keine neue App-Version.
