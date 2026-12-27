// „Was wäre, wenn …?“: Originalcode aus der App, ohne Browser oder Netzwerk.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const source = readFileSync(join(__dirname, '../docs/index.html'), 'utf8')
  .split('<script type="text/plain" id="app">')[1].split('</script>')[0];
const script = new vm.Script(source.replace('/* ---------- Start ---------- */', `
  render = () => {};
  globalThis.app = { S, stats, seasonMatches, eloRun, titleChance, simDays, simTable, simVerdict, simTie, simState, simOutcomes,
    fill(day, scores, size = 3) {
      if (!SIM) SIM = simFresh();
      const d = SIM.days[day]; d.size = size; d.sc = [null, null, null];
      scores.forEach((s, i) => { d.sc[d.cnt + i] = s });
      return { table: simTable(SIM.days), state: simState(), text: simVerdict(simTable([]), simTable(SIM.days)), day: d };
    } };
`), { filename: 'docs/index.html#app' });
const names = ['Lennart', 'Steven', 'Elia', 'JB'];
const plain = x => JSON.parse(JSON.stringify(x));
const cfg = { season: 2, fmt: 2, length: 27, days: 9, start: 1 };

function start(matches, day, extra = {}) {
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [day + 'T12:00:00'])); } }
  const noop = () => {}, ctx = {
    Date: Clock, addEventListener: noop, ResizeObserver: class { observe() {} },
    document: { head: { querySelector: noop }, body: { innerHTML: '' }, querySelectorAll: () => [], addEventListener: noop,
      getElementById: id => id === 'data' ? { textContent: JSON.stringify({ cfg: { ...cfg, ...extra }, matches }) } : {} },
    window: { claude: { onResults: noop, use: async () => null } }
  };
  script.runInNewContext(ctx, { timeout: 1000 });
  assert.equal(ctx.app.S.status, 'ok');
  return ctx.app;
}
let id = 0;
const evening = (day, a, scores) => scores.map((score, i) => ({ id: 'm' + ++id, season: 2, date: day, n: 3, fun: false,
  at: Date.parse(day + 'T18:00:00Z') + i, a, b: names.filter(n => !a.includes(n)), sets: [score] }));
// Fünf gespielte Spieltage der Saison 2, Stand 21.12.2026.
const played = [
  ...evening('2026-12-06', ['Elia', 'Lennart'], [[5, 6], [6, 4], [1, 6]]),
  ...evening('2026-12-07', ['Elia', 'Steven'], [[6, 2], [6, 1], [6, 1]]),
  ...evening('2026-12-13', ['Elia', 'JB'], [[6, 2], [3, 6], [5, 6]]),
  ...evening('2026-12-15', ['Elia', 'Lennart'], [[4, 6], [6, 3], [6, 4]]),
  ...evening('2026-12-21', ['Elia', 'Steven'], [[6, 3], [6, 0], [6, 2]])
];
const rows = t => Array.from(t.players, (p, k) => [t.ranks[k], p.name, p.gd]);
const app = () => start(played, '2026-12-22');
const duo = [[6, 4], [6, 3]];

test('Ausgangslage und offene Spieltage', () => {
  const a = app();
  assert.deepEqual(rows(a.simTable([])), [[1, 'Steven', 50], [2, 'Elia', 44], [3, 'Lennart', -42], [4, 'JB', -52]]);
  assert.deepEqual(Array.from(a.simDays(), d => [d.no, d.pair]), [[6, 0], [7, 1], [8, 2], [9, 0]]);
});

for (const [name, scores, size, expected, state] of [
  ['A · 90 Minuten', [...duo, [5, 6]], 3, [[1, 'Elia', 50], [2, 'Steven', 44], [3, 'JB', -46], [4, 'Lennart', -48]], 'Stand nach Matchday 6'],
  ['B · ein Game weniger', [...duo, [4, 6]], 3, [[1, 'Elia', 48], [2, 'Steven', 46], [3, 'Lennart', -46], [4, 'JB', -48]], 'Stand nach Matchday 6'],
  ['C · 60 Minuten', duo, 2, [[1, 'Elia', 54], [2, 'Steven', 40], [3, 'JB', -42], [4, 'Lennart', -52]], 'Stand nach Matchday 6'],
  ['C noch offen, vorläufig nur +8', duo, 3, [[1, 'Elia', 52], [2, 'Steven', 42], [3, 'JB', -44], [4, 'Lennart', -50]], 'Zwischenstand, 2 von 3'],
  ['D · geteilter erster Platz', [[6, 5], [6, 4], [5, 6]], 3, [[1, 'Steven', 47], [1, 'Elia', 47], [3, 'Lennart', -45], [4, 'JB', -49]], 'Stand nach Matchday 6']
]) test(name, () => {
  const r = app().fill(0, scores, size);
  assert.deepEqual(rows(r.table), expected);
  assert.equal(r.state, state);
});

test('Texte nennen Platzwechsel und Gleichstand', () => {
  const a = app();
  assert.equal(a.fill(0, [...duo, [5, 6]]).text, 'Elia zieht an Steven vorbei auf Platz 1. JB zieht an Lennart vorbei auf Platz 3.');
  assert.equal(a.fill(0, [[6, 5], [5, 6], [5, 6]]).text, 'Alle Plätze bleiben, wie sie sind.');
  const tie = a.fill(0, [[6, 5], [6, 4], [5, 6]]);
  assert.equal(tie.text, 'Steven und Elia teilen sich Platz 1.');
  assert.match(a.simTie(tie.table), /^Steven und Elia haben beide \+47\./);
});

test('Ausgänge des letzten Matches decken 6:0 bis 0:6 ab', () => {
  const a = app(), { day } = a.fill(0, duo), before = plain(day);
  const out = Array.from(a.simOutcomes(day, 2), g => [g.from.join(':'), g.to.join(':'), Array.from(g.t.players, p => p.name).join()]);
  assert.deepEqual(out, [
    ['6:0', '5:6', 'Elia,Steven,JB,Lennart'],
    ['4:6', '4:6', 'Elia,Steven,Lennart,JB'],
    ['3:6', '0:6', 'Steven,Elia,Lennart,JB']
  ]);
  // Auch ein 5:5 kann die Reihenfolge entscheiden.
  const close = app(), e = close.fill(0, [[6, 4], [6, 5]]);
  assert.deepEqual(Array.from(close.simOutcomes(e.day, 2), g => [g.from.join(':'), g.to.join(':')]),
    [['6:0', '6:5'], ['5:5', '5:5'], ['5:6', '0:6']]);
  assert.deepEqual(plain(day), before);
});

test('Unvollständige und ungültige Ergebnisse zählen nicht als 0:0', () => {
  const r = app().fill(0, [[6, null], [6, 6], [7, 2]]);
  assert.deepEqual(rows(r.table), rows(app().simTable([])));
  assert.equal(r.state, 'Aktueller Stand');
});

test('Laufender Spieltag: gespieltes Match bleibt fest und wechselt mit der Dauer den Faktor', () => {
  const live = () => start([...played, ...evening('2026-12-22', ['Elia', 'JB'], [[6, 4]])], '2026-12-22');
  const gd = r => rows(r.table).map(x => x[2]);
  assert.equal(live().simDays()[0].cnt, 1);
  assert.deepEqual(gd(live().fill(0, [[6, 3], [5, 6]])), [50, 44, -46, -48]);
  assert.deepEqual(gd(live().fill(0, [[6, 3]], 2)), [54, 40, -42, -52]);
  const ended = start([...played, ...evening('2026-12-22', ['Elia', 'JB'], duo)], '2026-12-22', { ended: '2026-12-22' });
  assert.equal(ended.simDays()[0].no, 7);
});

test('Restsaison, Saisonende und echte Daten', () => {
  const a = app(), real = JSON.stringify([a.S.matches, a.S.cfg, a.eloRun().R, a.titleChance(2), a.stats(a.seasonMatches(2))]);
  let r;
  for (let d = 0; d < 4; d++) r = a.fill(d, [[6, 2], [6, 2], [3, 6]]);
  assert.equal(r.state, 'Endstand Saison 2');
  assert.equal(r.table.players.reduce((n, p) => n + p.gd, 0), 0);
  assert.ok(r.table.players.every(p => p.m === 27));
  assert.equal(JSON.stringify([a.S.matches, a.S.cfg, a.eloRun().R, a.titleChance(2), a.stats(a.seasonMatches(2))]), real);
  assert.equal(start([], '2026-12-22').simDays().length, 0);
  assert.equal(start(played, '2026-12-22', { days: 5 }).simDays().length, 0);
});
