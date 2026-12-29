// Vor der Veröffentlichung: node scripts/version.cjs. Kein Build und keine Pakete nötig.
const { readFileSync, writeFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { join } = require('node:path');
const path = file => join(__dirname, '../docs', file);
const hash = data => createHash('sha256').update(data).digest('hex').slice(0, 16);

function release(read) {
  // Geänderte Dateien erhalten neue Cache-Adressen, unveränderte bleiben im Cache.
  const attach = (text, file, data = read(file)) => {
    const ref = new RegExp(file.replaceAll('.', '\\.') + '(?:\\?v=[\\w-]+)?(?=["\'])', 'g');
    if (!ref.test(text)) throw Error('Verweis fehlt: ' + file);
    return text.replace(ref, file + '?v=' + hash(data));
  };
  let manifest = read('manifest.webmanifest').toString();
  for (const { src } of JSON.parse(manifest).icons) manifest = attach(manifest, src.split('?')[0]);
  let html = attach(read('index.html').toString(), 'manifest.webmanifest', manifest);
  for (const file of ['gh-loader.js', 'restore.js', 'vendor/three.min.js', 'icons/icon.svg', 'icons/apple-touch-icon.png'])
    html = attach(html, file);
  const tag = /<meta id="appVersion" content="[^"]*">/;
  if (!tag.test(html)) throw Error('Versionsangabe fehlt');
  // Ergebnisse gehören nicht zum Programmstand.
  const id = hash(html.replace(tag, '').replace(/<script type="application\/json" id="data">[\s\S]*?<\/script>/, ''));
  return { 'manifest.webmanifest': manifest, 'index.html': html.replace(tag, '<meta id="appVersion" content="' + id + '">'), 'version.txt': id + '\n' };
}

// Ohne Netz und ohne gespeicherte Kopie zeigt die App den Stand vom Tag der Veröffentlichung.
release.embed = (html, data) => html.replace(/(<script type="application\/json" id="data">)[\s\S]*?(?=<\/script>)/,
  (_, tag) => tag + JSON.stringify(JSON.parse(data)).replaceAll('<', '\\u003c'));

if (require.main === module) {
  const loader = readFileSync(join(__dirname, '../gh-loader.js'));
  const files = release(file => file === 'gh-loader.js' ? loader : readFileSync(path(file)));
  files['index.html'] = release.embed(files['index.html'], readFileSync(path('data.json')));
  writeFileSync(path('gh-loader.js'), loader);
  for (const [file, text] of Object.entries(files)) writeFileSync(path(file), text);
  console.log('App-Version', files['version.txt'].trim());
}
module.exports = release;
