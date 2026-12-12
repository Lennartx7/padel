"""Baut aus der Artifact-Fassung (src.html) die GitHub-Pages-Fassung in site/."""
import json, re, sys
from pathlib import Path

src = Path(sys.argv[1] if len(sys.argv) > 1 else 'src.html').read_text(encoding='utf-8')
out = Path('docs')

data = re.search(r'<script type="application/json" id="data">(.*?)</script>', src, re.S).group(1)
json.loads(data)
(out / 'data.json').write_text(data, encoding='utf-8')

head = '''<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#F4F6F1">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="Padel">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
'''
assert src.count("sc.src='https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'") == 1
src = src.replace("sc.src='https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'", "sc.src='vendor/three.min.js'")
# Hauptskript erst nach dem Laden von data.json ausführen
i = src.index('<script>\n{\n')
assert src.count('<script>\n{\n') == 1 and src.rstrip().endswith('</script>')
src = src[:i] + '<script type="text/plain" id="app">\n{\n' + src[i + len('<script>\n{\n'):]
src = src.rstrip() + '\n<script src="gh-loader.js"></script>\n'
(out / 'index.html').write_text(head + src, encoding='utf-8')
Path(out / 'gh-loader.js').write_text(Path('gh-loader.js').read_text(encoding='utf-8'), encoding='utf-8')
print('ok', len(src))
