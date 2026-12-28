// Reine Lesekopien, keine echten Schreibziele.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const read = file => readFileSync(join(__dirname, '../docs', file), 'utf8');
const ctx = { window: {} };
vm.runInNewContext(read('restore.js'), ctx);
const src = read('index.html');
const setErr = vm.runInNewContext(src.match(/const AME_DAYS=.*/)[0] + src.slice(src.indexOf('function setErr('), src.indexOf('function check(){')) + 'setErr');
const players = ['Lennart', 'Steven', 'Elia', 'JB'];
const cfg = { season: 2, length: 27, days: 9, fmt: 2 };
const game = i => ({ id: 'm' + i, at: i, date: '2026-12-15', season: 2, a: players.slice(0, 2),
  b: players.slice(2), sets: [[6, 4]], fun: false, n: 3 });
const current = { cfg, matches: [game(1), game(3), game(4)] };
const previous = { cfg: { ...cfg, days: 6 }, matches: [game(1), game(2), { ...game(3), sets: [[7, 5]] }] };
const plain = x => JSON.parse(JSON.stringify(x));
const compare = (doc, old) => ctx.window.PadelRestore.compare(JSON.stringify(doc), JSON.stringify(old), players, setErr);

test('Vorschau erkennt nur echte Unterschiede und übernimmt ausschließlich die Auswahl', () => {
  const { changes, merge } = compare(current, previous);
  assert.deepEqual(Array.from(changes, c => c.settings ? 'cfg' : c.next.id), ['m3', 'm2', 'cfg']);
  assert.throws(() => merge(new Set()));
  assert.throws(() => merge(new Set([{ next: game(5) }])));
  assert.deepEqual(plain(merge(new Set([changes[1]]))), { cfg, matches: [1, 2, 3, 4].map(game) });
  assert.deepEqual(plain(merge(new Set([changes[0]]))), { cfg, matches: [game(1), previous.matches[2], game(4)] });
  assert.deepEqual(plain(merge(new Set(changes))), { cfg: previous.cfg, matches: [...previous.matches, game(4)] });
  assert.deepEqual(plain(merge(new Set([changes[2]]))), { cfg: previous.cfg, matches: current.matches });
});

test('Ältere Saison entfernt weder aktuelle Spiele noch die aktuelle Saison', () => {
  const later = { cfg: { ...cfg, season: 3 }, matches: [...current.matches, { ...game(5), season: 3 }] };
  const old = compare(later, previous);
  assert.ok(old.changes.every(c => !c.settings));
  assert.equal(old.merge(new Set(old.changes)).cfg.season, 3);
  const next = compare(current, later);
  assert.throws(() => next.merge(new Set(next.changes.filter(c => !c.settings))), /season/);
  assert.deepEqual(plain(next.merge(new Set(next.changes))), later);
});

test('Die eigene Datendatei lässt sich vollständig und verlustfrei einlesen', () => {
  const doc = JSON.parse(read('data.json'));
  assert.equal(compare(doc, doc).changes.length, 0);
  const result = compare({ cfg: doc.cfg, matches: [] }, doc);
  const recovered = plain(result.merge(new Set(result.changes)));
  assert.deepEqual(recovered.matches, doc.matches.toSorted((a, b) => a.at - b.at));
  const broken = plain(doc);
  broken.matches.find(m => m.id === 'm1796404619850').pre = false;
  assert.throws(() => compare(doc, broken));
});

for (const [name, corrupt] of Object.entries({
  'Doppelte ID': d => d.matches.push(game(1)),
  'Fremder Spieler': d => d.matches[0].a[0] = 'unbekannt',
  'Doppelter Spieler': d => d.matches[0].a[0] = 'Steven',
  'Nicht existierendes Datum': d => d.matches[0].date = '2026-02-30',
  'Gleichstand': d => d.matches[0].sets = [[6, 6]],
  'Ungültiger zweiter Satz': d => d.matches[0].sets.push([7, 1]),
  'Kein Sieger': d => d.matches[0].sets.push([1, 6]),
  'Ungültige Spieldauer': d => d.matches[0].n = 4,
  'Fehlende Saison': d => delete d.cfg.season,
  'Falsche Saisongrenze': d => d.matches[0].season = 3,
  'Fremde Felder': d => d.matches[0].extra = 'x',
  'Abweichende Pre-Markierung': d => d.matches[0].pre = true
})) {
  test('Ungültige Sicherung ablehnen – ' + name, () => {
    const doc = plain(previous);
    corrupt(doc);
    assert.throws(() => compare(current, doc));
  });
}
