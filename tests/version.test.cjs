const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const release = require('../scripts/version.cjs');
const read = file => readFileSync(join(__dirname, '../docs', file));
const files = release(read);

test('Veröffentlichung vollständig und beide Loader identisch', () => {
  const hint = 'Vor Veröffentlichung node scripts/version.cjs ausführen';
  assert.ok(read('gh-loader.js').equals(read('../gh-loader.js')), hint);
  for (const [file, text] of Object.entries(files))
    assert.ok(read(file).toString() === text, file + ': ' + hint);
});

test('Inhalt von HTML, CSS, App und lokalen Dateien bestimmt die Version', () => {
  const change = (file, edit) => release(f => f === file ? edit(read(f).toString()) : read(f));
  for (const marker of ['<title>', '<style>', 'function loadSeason(text)']) {
    const next = change('index.html', s => s.replace(marker, marker + ' '));
    assert.notEqual(next['version.txt'], files['version.txt']);
  }
  for (const file of ['gh-loader.js','restore.js','vendor/three.min.js','manifest.webmanifest','icons/icon.svg','icons/icon-192.png']) {
    const next = change(file, s => s + ' ');
    assert.notEqual(next['version.txt'], files['version.txt'], file);
    const target = file.endsWith('.png') ? 'manifest.webmanifest' : 'index.html';
    const url = set => set[target].split(file + '?v=')[1].slice(0, 16);
    assert.notEqual(url(next), url(files), file);
  }
  for (const file of ['data.json','index.html']) {
    const next = change(file, s => s.replace('"matches":', '"matches": '));
    assert.equal(next['version.txt'], files['version.txt']);
  }
});

test('Die Ersatzdaten im HTML folgen data.json, ohne die Version zu ändern', () => {
  const html = files['index.html'], doc = { cfg: { season: 9 }, matches: [{ id: "$' </script>" }] };
  const next = release.embed(html, JSON.stringify(doc, null, 1));
  const block = next.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1];
  assert.deepEqual(JSON.parse(block), doc);
  assert.equal(next.replace(block, ''), html.replace(/(id="data">)[\s\S]*?(?=<\/script>)/, '$1'));
  assert.equal(release(f => f === 'index.html' ? next : read(f))['version.txt'], files['version.txt']);
});
