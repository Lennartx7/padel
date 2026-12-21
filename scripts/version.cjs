// Einmal vor der Veröffentlichung ausführen. Die App bleibt eine statische Seite.
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const dir = join(__dirname, '../docs');
const hash = data => createHash('sha256').update(data).digest('hex').slice(0, 16);

function release(read) {
  // Jede lokale Ressource bekommt ihren eigenen Cache-Schlüssel, auch bei verzögertem Laden.
  const assets = /\b(gh-loader\.js|restore\.js|vendor\/three\.min\.js|icons\/[\w-]+\.(?:png|svg))(?:\?v=[\w-]+)?/g;
  const stamp = text => text.replace(assets, (_, path) => path + '?v=' + hash(read(path)));
  const manifest = stamp(read('manifest.webmanifest').toString());
  const page = stamp(read('index.html').toString())
    .replace(/manifest\.webmanifest(?:\?v=[\w-]+)?/, 'manifest.webmanifest?v=' + hash(manifest))
    .replace(/<html lang="de"(?: data-version="[a-f0-9]+")?>/, '<html lang="de">');
  // Ergebnisse inklusive der eingebetteten Ersatzkopie haben ihren eigenen Abgleich.
  const id = hash(page.replace(/<script type="application\/json" id="data">[\s\S]*?<\/script>/, ''));
  return {
    'index.html': page.replace('<html lang="de">', '<html lang="de" data-version="' + id + '">'),
    'manifest.webmanifest': manifest,
    'version.txt': id + '\n'
  };
}

module.exports = release;
if (require.main === module) {
  const files = release(path => readFileSync(join(dir, path)));
  for (const [path, content] of Object.entries(files)) writeFileSync(join(dir, path), content);
}
