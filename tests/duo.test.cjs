// Saison mit festen Teams: Originalcode aus der App, ohne Browser oder Netzwerk.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const read = file => readFileSync(join(__dirname, '../docs', file), 'utf8');
const source = read('index.html').split('<script type="text/plain" id="app">')[1].split('</script>')[0];
const script = new vm.Script(source.replace('/* ---------- Start ---------- */', `
  render = () => {};
  globalThis.app = { S, duoOf, duoStand, duoLead, seasonPlan, seasonDone, seasonLen, suggest, seasonMatches, dayInfo,
    titlesFor, titleChance, simDays, recapCards, cineData, seasonRecord, goalsHtml, stats,
    draft(e) { E = { sets: [[6, 4]], date: today(), at: Date.now(), fun: false, ...e }; return entryDraft(); } };
`), { filename: 'docs/index.html#app' });
const plain = x => JSON.parse(JSON.stringify(x));
const A = ['Elia', 'Lennart'], B = ['JB', 'Steven'];
// Paarung 1 aus PAIRS: Lennart und Elia gegen Steven und JB.
const cfg = { season: 3, fmt: 2, length: 27, days: 6, start: 1, duo: { 3: 1 } };
const DAYS = ['2027-01-04', '2027-01-08', '2027-01-12', '2027-01-16'];

function start(matches, extra = {}, now = '2027-02-01') {
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now + 'T12:00:00'])); } }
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
// Ergebnisse aus Sicht von Elia und Lennart. Jedes zweite Match ist mit vertauschten Seiten gespeichert.
const day = (k, scores, extra = {}) => scores.map((s, i) => ({ id: `d${k}m${i}`, at: Date.parse(DAYS[k] + 'T18:00:00Z') + i,
  date: DAYS[k], season: 3, n: 3, fun: false, ...(i % 2 ? { a: B, b: A, sets: [[s[1], s[0]]] } : { a: A, b: B, sets: [s] }), ...extra }));
const WIN = [[6, 2], [6, 3], [4, 6]], LOSS = [[3, 6], [4, 6], [6, 5]];
const wins = app => plain(app.duoStand(3).wins);

test('Den Matchday gewinnt das Team mit mehr gewerteten Games, nicht mit mehr Siegen', () => {
  const app = start(day(0, [[6, 5], [6, 5], [0, 6]]));
  assert.deepEqual(plain(app.duoStand(3).days[0].games), [18, 27]);
  assert.deepEqual(wins(app), [0, 1]);
});

test('Bei gleich vielen gewerteten Games entscheidet das letzte Match', () => {
  assert.deepEqual(wins(start(day(0, [[6, 4], [6, 5], [4, 6]]))), [0, 1]);
  assert.deepEqual(wins(start(day(0, [[4, 6], [5, 6], [6, 4]]))), [1, 0]);
});

test('Nach zwei gewonnenen Matchdays ist die Saison vorbei', () => {
  const app = start([...day(0, WIN), ...day(1, WIN)]);
  assert.deepEqual(wins(app), [2, 0]);
  assert.equal(app.seasonDone(3), true);
  assert.equal(app.seasonPlan(3).length, 2);
  assert.equal(app.seasonLen(3), 6);
  assert.equal(app.duoLead(3), 0);
  assert.deepEqual(plain(app.suggest(app.seasonMatches(3), 3)), []);
});

test('Bei 1:1 folgt ein dritter Matchday, der die Saison entscheidet', () => {
  const app = start([...day(0, WIN), ...day(1, LOSS)]);
  assert.equal(app.seasonDone(3), false);
  assert.equal(app.duoLead(3), -1);
  assert.deepEqual(plain(app.seasonPlan(3).map(d => d.pair)), [1, 1, 1]);
  assert.deepEqual(plain(app.suggest(app.seasonMatches(3), 3)), [1, 1, 1]);
  const end = start([...day(0, WIN), ...day(1, LOSS), ...day(2, LOSS)]);
  assert.deepEqual(wins(end), [1, 2]);
  assert.equal(end.seasonDone(3), true);
  assert.equal(end.duoLead(3), 1);
});

test('Ein laufender Matchday zählt erst, wenn er fertig oder beendet ist', () => {
  const two = [...day(0, WIN), ...day(1, WIN.slice(0, 2))];
  const live = start(two, {}, DAYS[1]);
  assert.deepEqual(wins(live), [1, 0]);
  assert.equal(live.duoStand(3).days[1].win, null);
  assert.equal(live.seasonDone(3), false);
  const ended = start(two, { ended: DAYS[1] }, DAYS[1]);
  assert.deepEqual(wins(ended), [2, 0]);
  assert.equal(ended.seasonDone(3), true);
});

test('Spaßmatches zählen nicht', () => {
  const app = start([...day(0, WIN), ...day(1, [[0, 6]], { fun: true })]);
  assert.deepEqual(wins(app), [1, 0]);
});

test('Die Saison danach wechselt wieder die Paarungen, die feste bleibt im Rückblick fest', () => {
  const app = start([...day(0, WIN), ...day(1, WIN)], { season: 4 });
  assert.equal(app.duoOf(3), 1);
  assert.equal(app.duoOf(4), undefined);
  assert.equal(app.seasonPlan(4).length, 6);
  assert.deepEqual([0, 1, 2].map(p => app.seasonPlan(4).filter(d => d.pair === p).length), [2, 2, 2]);
  assert.equal(app.seasonDone(3), true);
  assert.deepEqual(wins(app), [2, 0]);
});

test('Das Eintragen nutzt in einer festen Saison immer dieselben Teams, außer zum Spaß', () => {
  const app = start(day(0, WIN));
  assert.deepEqual(plain([app.draft({ pair: 0 }).doc.a, app.draft({ pair: 0 }).doc.b]), [[2, 0], [3, 1]]);
  assert.deepEqual(plain(app.draft({ pair: 0, fun: true }).doc.a).sort(), [2, 3]);
  // Nach dem Saisonende beginnt die nächste Saison, dort ist die Paarung wieder frei.
  const next = start([...day(0, WIN), ...day(1, WIN)]).draft({ pair: 0 });
  assert.equal(next.doc.season, 4);
  assert.deepEqual(plain(next.doc.a).sort(), [2, 3]);
  assert.deepEqual(plain(next.cfg.duo), { 3: 1 });
});

test('Die Einzelwertung pausiert: keine Titel, keine Titelchance, kein Simulator, keine Platzziele', () => {
  const app = start(day(0, WIN));
  assert.deepEqual(plain(app.titlesFor(3)), []);
  assert.equal(app.titleChance(3), null);
  assert.deepEqual(plain(app.simDays()), []);
  assert.equal(app.goalsHtml(app.seasonMatches(3), [1, 1, 1]), '');
  assert.deepEqual([0, 1, 2, 3].map(i => app.seasonRecord(i, 3).rank), [1, 2, 1, 2]);
});

test('Rückblick und Zusammenfassung nennen das Team und den Stand nach Matchdays', () => {
  const app = start([...day(0, LOSS), ...day(1, WIN), ...day(2, WIN)]);
  const cards = app.recapCards(3);
  assert.equal(cards[0].h, 'Elia und Lennart gewinnen Saison 3');
  assert.equal(cards[0].v, '2:1');
  assert.ok(cards.every(c => c.k !== 'Bestes Duo'));
  const cine = app.cineData(3, DAYS[1]);
  assert.deepEqual(plain(cine.before.map(x => [x.rank, x.gd])), [[2, 0], [1, 1]]);
  assert.deepEqual(plain(cine.after.map(x => [x.rank, x.gd])), [[1, 1], [1, 1]]);
});

test('Ungültige Angaben zu festen Teams werden nicht übernommen', () => {
  for (const duo of [{ 3: 7 }, { 3: '1' }, { x: 1 }, [1], 'nein', null])
    assert.equal(start(day(0, WIN), { duo }).duoOf(3), undefined);
});

test('Sicherungen mit festen Teams lassen sich wiederherstellen, ungültige nicht', () => {
  const ctx = { window: {} };
  vm.runInNewContext(read('restore.js'), ctx);
  const doc = (duo, season = 3) => JSON.stringify({ cfg: { ...cfg, season, duo }, matches: day(0, WIN) });
  const compare = (a, b) => ctx.window.PadelRestore.compare(a, b, ['Lennart', 'Steven', 'Elia', 'JB'], () => '');
  assert.equal(compare(doc({ 3: 1 }), doc({ 3: 1 })).changes.length, 0);
  assert.equal(compare(doc({ 3: 1 }), doc({ 3: 2 })).changes.length, 1);
  for (const duo of [{ 3: 5 }, { x: 1 }, { 4: 1 }, [1], null]) assert.throws(() => compare(doc({ 3: 1 }), doc(duo)));
});
