# Padel-Saison

## Tech-Stack
Stufe 1 (statische Seite): HTML, CSS, JavaScript ohne Framework und ohne Build, Hosting GitHub Pages aus `docs/` (Lennarts Wunsch statt Vercel).

| Schicht | Werkzeug |
|---|---|
| Seite | `docs/index.html`, aus der Artifact-Fassung erzeugt mit `python3 build.py <artifact.html>` |
| Daten | `docs/data.json` |
| Speichern | `docs/gh-loader.js` ersetzt `window.claude`: liest `data.json`, schreibt per GitHub-API mit einem Fine-grained Token (nur dieses Repo, Contents read/write) aus localStorage `padel-gh-token` |
| 3D | three.js r128 lokal in `docs/vendor/` |

Verboten: Token im Code, Skripte von fremden Servern (der Token liegt im localStorage).

## Arbeitsweise
`gh-loader.js` im Hauptordner ist die Quelle, `build.py` kopiert ihn nach `docs/`. Vor dem Build die aktuelle `docs/data.json` aus dem Repo übernehmen, damit keine Ergebnisse verloren gehen: build.py überschreibt data.json mit dem data-Block der Eingabe.
