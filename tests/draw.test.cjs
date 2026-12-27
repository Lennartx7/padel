// Unentschieden bei Zeitende, z. B. 5:5: Originalcode aus der App, ohne Browser oder Netzwerk.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const read = file => readFileSync(join(__dirname, '../docs', file), 'utf8');
const source = read('index.html').split('<script type="text/plain" id="app">')[1].split('</script>')[0];
const script = new vm.Script(source.replace('/* ---------- Start ---------- */', `
  render = () => {};
  globalThis.app = { S, seasonMatches, stats, eloRun, eloView, playerRun, playerRecord, consistency, recapCards, pairHist, rivalHtml,
    duelHtml, mv, upset, titlesFor, duoStand, duoLadder, duoTitle, mdBarHtml, seasonDone, setErr, scorePreview, bilanzBsp,
    entry(sets) { E = { pair: 1, sets, date: today(), at: Date.now(), fun: false }; return check(); } };
`), { filename: 'docs/index.html#app' });
const plain = x => JSON.parse(JSON.stringify(x));
const A = ['Elia', 'Lennart'], B = ['JB', 'Steven'];
const L = 0, S = 1;
const cfg = { season: 2, fmt: 2, length: 27, days: 9, start: 1 };

function start(matches, extra = {}) {
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : ['2027-02-01T12:00:00'])); } }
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
const DAYS = ['2027-01-04', '2027-01-08', '2027-01-12'];
// Ergebnisse aus Sicht von Elia und Lennart, jedes zweite Match mit vertauschten Seiten gespeichert.
const day = (k, scores, extra = {}) => scores.map((s, i) => ({ id: `d${k}m${i}`, at: Date.parse(DAYS[k] + 'T18:00:00Z') + i,
  date: DAYS[k], season: 2, n: 3, fun: false, ...(i % 2 ? { a: B, b: A, sets: [[s[1], s[0]]] } : { a: A, b: B, sets: [s] }), ...extra }));
const player = (app, i) => app.stats(app.seasonMatches(2)).players.find(p => p.i === i);
const record = (app, i) => app.playerRecord(app.playerRun(i, app.eloView().hist[i]));

test('Eintragen: 1:1 bis 5:5 gelten bei einem Satz, 0:0 und 6:6 nicht', () => {
  const app = start([]);
  for (let g = 1; g <= 5; g++) assert.equal(app.entry([[g, g]]).ok, true, g + ':' + g);
  for (const g of [0, 6, 7]) assert.equal(app.entry([[g, g]]).ok, false, g + ':' + g);
  assert.match(app.setErr([6, 6]), /7:6/);
  assert.equal(app.entry([[6, 4], [4, 6]]).ok, false, 'Entscheidungssatz fehlt');
  assert.doesNotMatch(app.scorePreview({ a: [0, 2], b: [1, 3], sets: [[5, 5]] }), / win/);
});

test('Wertung: weder Sieg noch Niederlage, Bilanz 0, gewonnene Games zählen gewichtet', () => {
  const app = start(day(0, [[6, 4], [5, 5], [5, 5]]));
  const l = player(app, L), s = player(app, S);
  assert.deepEqual([l.m, l.w, l.l, l.gw, l.gl, l.gd], [3, 1, 0, 26, 24, 2]);
  assert.deepEqual([s.m, s.w, s.l, s.gw, s.gl, s.gd], [3, 0, 1, 24, 26, -2]);
});

test('Elo: das stärker eingeschätzte Team verliert beim 5:5 Punkte, egal auf welcher Seite es steht', () => {
  for (const k of [2, 3]) {
    const h = start(day(0, [[6, 0], [6, 0], [5, 5], [5, 5]].slice(0, k + 1))).eloRun().hist;
    assert.ok(h[L][k].d < 0);
    assert.equal(h[S][k].d, -h[L][k].d);
  }
});

test('Anzeige: kein Team ist als Sieger markiert, keine Überraschung', () => {
  const app = start([...day(0, [[6, 0], [6, 0], [5, 5]]), ...day(1, [[5, 5], [5, 5]], { season: 1 })], { fmt: 2 });
  for (const m of app.S.matches) {
    const v = app.mv(m), draw = m.sets[0][0] === m.sets[0][1];
    assert.deepEqual([v.fWin, v.bWin], draw ? [false, false] : [true, false]);
    if (draw) assert.equal(app.upset(m), false);
  }
});

test('Profil: Unentschieden beendet Serien und zählt nicht als Niederlage', () => {
  for (const i of [L, S]) {
    const app = start(day(0, [[6, 4], [5, 5], [6, 3]])), r = record(app, i);
    assert.deepEqual([r.best, r.worst, Math.abs(r.run)], i === L ? [1, 0, 1] : [0, 1, 1]);
    assert.equal(r.after.n, i === L ? 0 : 1);
  }
  const app = start(day(0, [[6, 4], [5, 5]])), r = record(app, L);
  assert.equal(r.run, 0);
  assert.equal(r.lossAvg, null);
  assert.match(app.consistency(r), /<dt>Aktuelle Serie<\/dt><dd>Keine</);
});

test('Direkte Duelle zählen Unentschieden für niemanden', () => {
  const app = start(day(0, [[6, 4], [5, 5], [5, 5]]));
  assert.match(app.pairHist(1, app.eloRun().R), /^Bisher 3-mal gespielt: ein Sieg für Elia und Lennart, keiner für JB und Steven, dazu 2 Unentschieden\.$/);
  assert.match(app.rivalHtml(app.S.matches), />1 : 0</);
  app.S.duel = [L, S];
  assert.match(app.duelHtml(app.S.matches), /<b>1<\/b><span>:<\/span><b>0<\/b>/);
  const only = start(day(0, [[5, 5]]));
  assert.match(only.pairHist(1, only.eloRun().R), /^Bisher einmal gespielt, das Match endete unentschieden\.$/);
});

test('Rückblick, Saisontitel und Beispielsatz nennen bei Unentschieden keinen Sieger', () => {
  const app = start(day(0, [[5, 5], [5, 5], [5, 5]]));
  const cards = plain(app.recapCards(2)).map(c => c.k);
  assert.ok(!cards.includes('Deutlichstes Match') && !cards.includes('Größte Überraschung'), cards.join());
  assert.doesNotMatch(app.bilanzBsp(app.S.matches), /5:5/);
  // Ein Sieg nach einem Unentschieden ist kein Comeback.
  const next = start([...day(0, [[5, 5], [6, 0]])], { season: 3 });
  assert.ok(!plain(next.titlesFor(2)).some(t => t.t === 'Comeback-König'));
});

const duo = { duo: { 2: 1 } };
test('Feste Teams: bei gleich vielen Games zählt das letzte Match mit einem Sieger', () => {
  const app = start(day(0, [[4, 6], [5, 4], [5, 5]]), duo), d = plain(app.duoStand(2).days[0]);
  assert.equal(d.even, true);
  assert.equal(d.win, 0);
  // Entscheidet das letzte Match selbst, ändert sich nichts.
  assert.equal(start(day(0, [[4, 6], [5, 5], [5, 4]]), duo).duoStand(2).days[0].win, 0);
});

test('Feste Teams: ein Matchday nur mit Unentschieden geht an niemanden und ist trotzdem gespielt', () => {
  const T = [[5, 5], [5, 5], [5, 5]], WIN = [[6, 2], [6, 3], [6, 1]];
  const one = start(day(0, T), duo);
  assert.equal(one.duoStand(2).days[0].win, null);
  assert.match(one.duoLadder(2), /unentschieden/);
  assert.doesNotMatch(one.duoLadder(2), /läuft/);
  assert.equal(one.duoTitle(2, 3, false)[0], 'Es steht 0:0');
  assert.match(one.mdBarHtml(2), /1 von höchstens 3 Matchdays gespielt/);
  const two = start([...day(0, T), ...day(1, WIN)], duo);
  assert.equal(two.seasonDone(2), false);
  assert.doesNotMatch(two.duoLadder(2), /nur bei 1:1/);
});

test('Sicherungen mit 5:5 lassen sich wiederherstellen', () => {
  const ctx = { window: {} };
  vm.runInNewContext(read('restore.js'), ctx);
  const now = { cfg, matches: [] }, old = { cfg, matches: day(0, [[5, 5]]) };
  const cmp = o => ctx.window.PadelRestore.compare(JSON.stringify(now), JSON.stringify(o), ['Lennart', 'Steven', 'Elia', 'JB'], start([]).setErr);
  assert.equal(cmp(old).changes.length, 1);
  old.matches[0].sets = [[6, 4], [4, 6]];
  assert.throws(() => cmp(old));
});
