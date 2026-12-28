// Americano-Saison: Originalcode aus der App, ohne Browser oder Netzwerk.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const read = file => readFileSync(join(__dirname, '../docs', file), 'utf8');
const source = read('index.html').split('<script type="text/plain" id="app">')[1].split('</script>')[0];
const script = new vm.Script(source.replace('/* ---------- Start ---------- */', `
  render = () => {};
  globalThis.app = { S, P, PAIRS, isAme, stats, shRank, seasonMatches, seasonDone, seasonOver, seasonPlan, seasonLen, suggest, dayInfo, ameOpen,
    finalPairs, eloRun, res, serial, setErr, viewMs, titleChance, titlesFor, simDays, goalsHtml, recapCards, cineData, seasonRecord,
    planShare, wOf, upset, shareRest,
    entry(e) { E = { sets: [[null, null]], date: today(), at: Date.now(), fun: false, ...e }; return { E, draft: entryDraft(), check: check() }; } };
`), { filename: 'docs/index.html#app' });
const plain = x => JSON.parse(JSON.stringify(x));
const cfg = { season: 3, fmt: 2, length: 27, days: 9, start: 1, ame: [3] };
const NAMES = ['Lennart', 'Steven', 'Elia', 'JB'];
// Paarungen A, B und C aus dem Spielkonzept, das Team mit Elia steht vorn.
const A = [['Elia', 'JB'], ['Lennart', 'Steven']], B = [['Elia', 'Lennart'], ['JB', 'Steven']], C = [['Elia', 'Steven'], ['JB', 'Lennart']];
const ORDER = [[A, B, C], [B, C, A], [C, A, B], [C, B, A], [A, C, B], [B, A, C]];
const date = ev => `2027-01-${String(4 * ev).padStart(2, '0')}`;

function start(matches, extra = {}, now = '2027-03-01') {
  class Clock extends Date { static now() { return new Clock().getTime(); } constructor(...a) { super(...(a.length ? a : [now + 'T12:00:00'])); } }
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
// Punkte aus Sicht von Elias Team, in der Reihenfolge des Spielplans. Jede zweite Runde ist mit vertauschten Seiten gespeichert.
const evening = (ev, scores, n = 3, extra = {}) => scores.map((x, i) => {
  const [a, b] = ORDER[ev - 1][i], y = n * 16 - x;
  return { id: `e${ev}r${i}`, at: Date.parse(date(ev) + 'T08:00:00Z') + i, date: date(ev), season: 3, n, ev, fun: false,
    ...(i % 2 ? { a: b, b: a, sets: [[y, x]] } : { a, b, sets: [[x, y]] }), ...extra };
});
const final = (sets, [a, b] = A, extra = {}) => ({ id: 'finale', at: Date.parse('2027-02-01T18:00:00Z'), date: '2027-02-01', season: 3, n: 3, ev: 7,
  fun: false, a, b, sets, ...extra });
const full = () => [1, 2, 3, 4, 5, 6].flatMap(ev => evening(ev, [26, 25, 27]));
const table = (app, ms = app.seasonMatches(3)) => { const p = app.stats(ms).players, r = app.shRank(p); return plain(p.map((x, k) => [r[k], x.name, x.total, x.bonus / 6])); };

test('Der Beispielabend aus dem Spielkonzept ergibt 82, 74, 72 und 66 Punkte', () => {
  const app = start(evening(1, [22, 25, 27]));
  assert.deepEqual(table(app), [[1, 'Steven', 82, 1], [2, 'Elia', 74, 0], [3, 'Lennart', 72, 0], [4, 'JB', 66, 0]]);
});

test('Den Bonus gibt es erst, wenn alle drei Runden gespielt sind', () => {
  const app = start(evening(1, [22, 25]));
  assert.ok(app.stats(app.seasonMatches(3)).players.every(p => p.bonus === 0));
  assert.deepEqual(plain(app.ameOpen(3)), { ev: 1, miss: [2], played: 2, n: 3 });
});

test('Bei Gleichstand am Abend teilen sich zwei, drei oder vier Spieler den Bonus', () => {
  const bonus = scores => { const app = start(evening(1, scores)); return app.stats(app.seasonMatches(3)).players.map(p => p.bonus).sort((x, y) => y - x); };
  assert.deepEqual(plain(bonus([24, 24, 24])), [1.5, 1.5, 1.5, 1.5]);
  // Lennart 24+25+23 = 72, Steven 24+23+25 = 72, Elia 24+25+25 = 74.
  assert.deepEqual(plain(bonus([24, 25, 25])), [6, 0, 0, 0]);
  // Elia 26+26+22 = 74, JB 26+22+26 = 74, Lennart 22+26+26 = 74, Steven 22+22+22 = 66.
  assert.deepEqual(plain(bonus([26, 26, 22])), [2, 2, 2, 0]);
  // Elia 26+24+24 = 74, JB 26+24+24 = 74, Lennart und Steven 70.
  assert.deepEqual(plain(bonus([26, 24, 24])), [3, 3, 0, 0]);
});

test('Abende mit 60 und 90 Minuten kommen ohne Umrechnung zusammen, jeder Abend verteilt seine Punkte vollständig', () => {
  const app = start([...evening(1, [26, 25, 27]), ...evening(2, [16, 18, 15], 2)]);
  const players = app.stats(app.seasonMatches(3)).players;
  assert.equal(players.reduce((sum, p) => sum + p.gw, 0), 2 * (144 + 96));
  assert.equal(players.reduce((sum, p) => sum + p.bonus, 0), 12);
  assert.ok(app.seasonMatches(3).every(m => app.wOf(m) === 1));
});

test('Gleichstand in der Tabelle: erst Tagessiege, dann gewonnene Runden, dann der letzte Abend, sonst geteilter Platz', () => {
  const app = start(evening(1, [24, 24, 24]));
  const rank = (...rows) => plain(app.shRank(rows.map((r, i) => ({ i, total: 80, bonus: 6, w: 3, last: 70, gd: 0, gw: 0, ...r }))));
  assert.deepEqual(rank({}, {}), [1, 1]);
  assert.deepEqual(rank({ last: 71 }, {}), [1, 2]);
  assert.deepEqual(rank({ w: 4 }, { last: 71 }), [1, 2]);
  assert.deepEqual(rank({ bonus: 12 }, { w: 5, last: 71 }), [1, 2]);
  assert.deepEqual(table(app).map(r => r[0]), [1, 1, 1, 1]);
  // Elia und JB sind an Abend 1 vorn, Lennart und Steven an Abend 2 genauso. Nur der letzte Abend trennt sie.
  const tied = start([...evening(1, [26, 24, 24]), ...evening(2, [24, 24, 22])]);
  assert.deepEqual(table(tied), [[1, 'Lennart', 147, .5], [1, 'Steven', 147, .5], [3, 'Elia', 147, .5], [3, 'JB', 147, .5]]);
});

test('Der Spielplan folgt dem Konzept: jede Paarung zweimal in jeder Runde', () => {
  const order = [];
  for (let ev = 1; ev <= 6; ev++) {
    const app = start([1, 2, 3, 4, 5, 6].slice(0, ev - 1).flatMap(k => evening(k, [26, 25, 27])));
    const open = app.ameOpen(3);
    assert.equal(open.ev, ev);
    assert.deepEqual(plain(app.suggest(app.seasonMatches(3), 3)), plain(open.miss));
    order.push(open.miss.map(p => 'ABC'[p]).join(''));
  }
  assert.deepEqual(order, ['ABC', 'BCA', 'CAB', 'CBA', 'ACB', 'BAC']);
});

test('Eine fehlende Runde bleibt offen, bis sie gespielt ist, und gehört dann zu ihrem Abend', () => {
  const late = { ...evening(2, [26, 25, 27])[2], date: date(3), at: Date.parse(date(3) + 'T17:00:00Z') };
  const before = start([...evening(1, [26, 25, 27]), ...evening(2, [26, 25])]);
  assert.deepEqual(plain(before.ameOpen(3)), { ev: 2, miss: [0], played: 2, n: 3 });
  assert.deepEqual(plain(before.seasonPlan(3).map(d => d.state)), ['done', 'now', 'plan', 'plan', 'plan', 'plan']);
  const after = start([...evening(1, [26, 25, 27]), ...evening(2, [26, 25]), late, ...evening(3, [30])]);
  assert.deepEqual(plain(after.dayInfo().days[3].map(d => [d.no, d.cnt, d.fin])), [[1, 3, true], [2, 3, true], [3, 1, false]]);
  assert.equal(after.dayInfo().days[3][1].date, date(2));
  assert.equal(after.stats(after.seasonMatches(3)).players.reduce((sum, p) => sum + p.bonus, 0), 12);
});

test('Nach sechs Abenden steht der Saisonsieger fest, vorbei ist die Saison erst nach dem Finale', () => {
  const app = start(full());
  assert.equal(app.seasonLen(3), 18);
  assert.equal(app.seasonDone(3), true);
  assert.equal(app.seasonOver(3), false);
  assert.equal(app.ameOpen(3).ev, 7);
  assert.deepEqual(plain(app.suggest(app.seasonMatches(3), 3)), []);
  const end = start([...full(), final([[6, 4], [6, 3]])]);
  assert.equal(end.seasonOver(3), true);
  assert.deepEqual(table(end), table(app));
  assert.deepEqual(plain(end.eloRun(Infinity, 3).R), plain(app.eloRun(Infinity, 3).R));
});

test('Das Finale: Platz 1 und 4 gegen Platz 2 und 3, bei geteilten Plätzen entscheidet das Los', () => {
  const app = start(full()), names = table(app).map(r => r[1]);
  const pairs = app.finalPairs(3);
  assert.equal(pairs.length, 1);
  const team = app.PAIRS[pairs[0]].find(t => t.includes(NAMES.indexOf(names[0])));
  assert.deepEqual(plain(team.map(i => NAMES[i])).sort(), [names[0], names[3]].sort());
  const even = start([1, 2, 3, 4, 5, 6].flatMap(ev => evening(ev, [24, 24, 24])));
  assert.equal(even.finalPairs(3).length, 3);
});

test('Sieger im Finale: zwei Sätze, Match-Tie-Break, bei Zeitende mehr Games', () => {
  const app = start(full()), win = sets => { const r = app.res(final(sets)); return r.draw ? null : r.winA; };
  assert.equal(win([[6, 4], [7, 6]]), true);
  assert.equal(win([[6, 1], [4, 6], [8, 10]]), false);
  assert.equal(win([[6, 4], [3, 4]]), true);
  assert.equal(win([[7, 5], [2, 4]]), null);
  assert.equal(win([[7, 5], [2, 4], [0, 1]]), false);
  // Der Match-Tie-Break zählt für die Elo wie ein Game, nicht mit seinen Punkten.
  const r = app.res(final([[6, 1], [4, 6], [8, 10]]));
  assert.deepEqual([r.ga, r.gb], [10, 8]);
});

test('Eintragen: nur offene Paarungen, Punkte ergeben zusammen genau 48 oder 32', () => {
  const app = start(evening(1, [26]), {}, date(1));
  const first = app.entry({ pair: 1, sets: [[26, 22]] });
  assert.equal(first.check.ok, true);
  assert.deepEqual([first.draft.doc.ev, first.draft.doc.n, first.draft.doc.season, first.draft.label], [1, 3, 3, 'Runde 2']);
  assert.equal(app.entry({ pair: 0, sets: [[26, 22]] }).draft.doc.a.length, 2);
  // Paarung 0 war schon dran, vorgeschlagen wird deshalb die nächste offene.
  assert.equal(app.entry({ pair: 0, sets: [[26, 22]] }).E.pair, 1);
  assert.equal(app.entry({ pair: 1, sets: [[24, 24]] }).check.ok, true);
  assert.equal(app.entry({ pair: 1, sets: [[48, 0]] }).check.ok, true);
  for (const s of [[26, 20], [16, 16], [30, 19], [49, -1], [null, null]]) assert.equal(app.entry({ pair: 1, sets: [s] }).check.ok, false, String(s));
  assert.equal(start([], {}, date(1)).entry({ pair: 0, n: 2, sets: [[17, 15]] }).check.ok, true);
});

test('Die Länge gilt für den ganzen Abend, auch wenn das Gerät inzwischen anders eingestellt ist', () => {
  const app = start(evening(1, [16], 2), {}, date(1));
  app.S.dur = 3;
  assert.equal(app.entry({ pair: 1, n: 3, sets: [[16, 16]] }).draft.doc.n, 2);
});

test('Zeit um: ab der Hälfte wird der Rest geteilt, davor wird die Runde später fertig gespielt', () => {
  const app = start([]);
  assert.deepEqual(plain(app.shareRest([22, 18], 48)), { sets: [26, 22] });
  assert.deepEqual(plain(app.shareRest([12, 12], 48)), { sets: [24, 24] });
  assert.match(app.shareRest([22, 17], 48).msg, /ungerade/);
  assert.match(app.shareRest([12, 11], 48).msg, /nächsten Matchday/);
  assert.match(app.shareRest([30, 20], 48).msg, /48/);
  assert.equal(app.shareRest([null, 4], 48).sets, undefined);
});

test('Finale eintragen: Teams aus der Tabelle, danach beginnt eine neue Americano-Saison', () => {
  const app = start(full(), {}, '2027-02-01'), pair = app.finalPairs(3)[0];
  const e = app.entry({ sets: [[6, 4], [6, 3]] });
  assert.equal(e.check.ok, true);
  assert.deepEqual([e.E.pair, e.draft.doc.ev, e.draft.doc.season, e.draft.label, e.draft.full], [pair, 7, 3, 'Finale', false]);
  const check = sets => app.entry({ sets }).check;
  assert.equal(check([[6, 4], [4, 6], [10, 8]]).ok, true);
  assert.equal(check([[6, 4], [4, 6], [12, 10]]).ok, true);
  assert.equal(check([[6, 4], [4, 6], [10, 9]]).ok, false);
  assert.equal(check([[6, 4], [4, 6], [12, 9]]).ok, false);
  assert.equal(check([[6, 4], [3, 3]]).ok, false);
  assert.match(check([[6, 4], [4, 6]]).msg, /1:0/);
  assert.equal(check([[6, 4], [3, 4]]).ok, true);
  assert.equal(check([[6, 4], [6, 4], [6, 4]]).ok, true);
  // Nach 2:0 gibt es keinen dritten Satz mehr.
  assert.equal(app.entry({ sets: [[6, 4], [6, 4], [6, 4]] }).draft.doc.sets.length, 2);
  const next = start([...full(), final([[6, 4], [6, 3]])], {}, '2027-02-10').entry({ sets: [[26, 22]] });
  assert.deepEqual([next.draft.full, next.draft.doc.season, next.draft.doc.ev, next.E.pair], [true, 4, 1, 0]);
  assert.deepEqual(plain(next.draft.cfg.ame), [3, 4]);
});

test('Ändern behält Abend, Länge und Seite, Spaßmatches laufen weiter mit Games', () => {
  const ms = evening(1, [22, 25, 27]), app = start(ms);
  const e = app.entry({ edit: 'e1r0', season: 3, pair: 0, sets: [[23, 25]], date: date(1) });
  assert.deepEqual([e.check.ok, e.draft.doc.ev, e.draft.doc.n], [true, 1, 3]);
  const fun = app.entry({ fun: true, pair: 0, sets: [[6, 4]] });
  assert.deepEqual([fun.check.ok, fun.draft.doc.ev, fun.draft.label], [true, undefined, 'Spaßmatch']);
  assert.equal(app.entry({ fun: true, pair: 0, sets: [[26, 22]] }).check.ok, false);
});

test('Gespeicherte Runden und das Finale kommen unverändert zurück', () => {
  const docs = [...evening(1, [22, 25, 27]), final([[6, 4], [4, 6], [10, 8]])], app = start(docs);
  assert.deepEqual(plain(app.S.matches.map(app.serial)), docs.map(d => plain(app.serial({ ...d, a: d.a.map(n => NAMES.indexOf(n)), b: d.b.map(n => NAMES.indexOf(n)) }))));
  assert.equal(app.serial(app.S.matches[0]).ev, 1);
});

test('Gesamt zählt Games: Runden fehlen dort, das Finale zählt mit', () => {
  const old = { id: 'alt', at: 1, date: '2026-12-15', season: 2, n: 3, fun: false, a: ['Elia', 'JB'], b: ['Lennart', 'Steven'], sets: [[6, 2]] };
  const app = start([old, ...full(), final([[6, 4], [6, 3]])]);
  app.S.view = 'all';
  assert.deepEqual(plain(app.viewMs().map(m => m.id)), ['alt', 'finale']);
  assert.equal(app.eloRun().hist[0].length, 20);
});

test('Die Elo rechnet Punkte in Games um: 26:22 wirkt wie ein 6:4', () => {
  const app = start(evening(1, [26])), h = app.eloRun(Infinity, 3).hist[2][0];
  assert.ok(Math.abs(h.act - .6) < .01);
  assert.ok(Math.abs(start(evening(1, [24])).eloRun(Infinity, 3).hist[2][0].d) < 1e-9);
});

test('Titelchance, Simulator, Platzziele und Titel aus Games pausieren', () => {
  const app = start(evening(1, [26, 25, 27]));
  assert.equal(app.titleChance(3), null);
  assert.deepEqual(plain(app.simDays()), []);
  assert.deepEqual(plain(app.titlesFor(3)), []);
  assert.equal(app.goalsHtml(app.seasonMatches(3), [1, 2, 0]), '');
  assert.ok(app.S.matches.every(m => !app.upset(m)));
});

test('Rückblick und Zusammenfassung zeigen Punkte und beide Titel', () => {
  const app = start([...full(), final([[6, 4], [6, 3]])]), rows = table(app), cards = app.recapCards(3);
  assert.equal(cards[0].h, `${rows[0][1]} gewinnt Saison 3`);
  assert.equal(cards[0].v, String(rows[0][2]).replace('.', ','));
  assert.equal(cards[1].k, 'Finalsieger');
  assert.equal(cards[1].h, 'Elia und JB gewinnen das Finale');
  assert.doesNotMatch(JSON.stringify(cards), /Games-Bilanz|NaN|undefined/);
  const one = start(evening(1, [22, 25, 27])), cine = one.cineData(3, 'A1');
  assert.deepEqual(plain(cine.after.map(x => [x.rank, x.gd])), [[3, 72], [1, 82], [2, 74], [4, 66]]);
  assert.equal(cine.n, 1);
});

test('Der geteilte Plan nennt drei Runden mit wechselnden Teams', () => {
  const app = start(evening(1, [22, 25, 27]));
  app.S.planSug = app.suggest(app.seasonMatches(3), 3);
  const { text } = app.planShare();
  assert.match(text, /Runde 1: Elia und Lennart gegen JB und Steven/);
  assert.match(text, /Runde 3: Elia und JB gegen Lennart und Steven/);
  assert.match(text, /48 Punkte/);
  assert.doesNotMatch(text, /Games|doppelt/);
});

test('Ohne Americano-Angabe bleibt alles beim Alten, ungültige Angaben werden nicht übernommen', () => {
  for (const ame of [{ 3: 1 }, ['3'], [0], [3, 3], 3, null]) assert.equal(start([], { ame }).isAme(3), false);
  const old = start([], { ame: undefined });
  assert.equal(old.isAme(3), false);
  assert.equal(old.seasonPlan(3).length, 9);
});

test('Sicherungen: gültige Americano-Saisons lassen sich wiederherstellen, widersprüchliche nicht', () => {
  const app = start([]), ctx = { window: {} };
  vm.runInNewContext(read('restore.js'), ctx);
  const doc = (matches, extra = {}) => JSON.stringify({ cfg: { ...cfg, ...extra }, matches });
  const compare = (a, b) => ctx.window.PadelRestore.compare(a, b, NAMES, app.setErr);
  const rounds = full(), all = [...rounds, final([[6, 4], [4, 6], [10, 8]])];
  assert.equal(compare(doc(rounds), doc(all)).changes.length, 1);
  assert.equal(compare(doc(all), doc([...rounds, final([[6, 4], [3, 4]])])).changes.length, 1);
  const bad = [
    doc(evening(1, [26, 25, 27], 3, { ev: 8 })), doc(evening(1, [26, 25, 27], 3, { ev: undefined })),
    doc(evening(1, [26, 25, 27]), { ame: undefined }), doc(evening(1, [26, 25, 27], 3, { fun: true })),
    doc([...evening(1, [26]), { ...evening(1, [26])[0], id: 'doppelt' }]), doc([...evening(1, [26]), ...evening(1, [16, 17], 2).slice(1)]),
    doc([{ ...evening(1, [26])[0], sets: [[26, 20]] }]), doc([{ ...evening(1, [26])[0], sets: [[26, 22], [26, 22]] }]),
    doc([...rounds, final([[6, 4], [4, 6]])]), doc([...rounds, final([[6, 4]]), final([[6, 4]], A, { id: 'zwei' })]),
    doc([], { ame: [4] }), doc([], { ame: [3, 3] }), doc([], { ame: 3 }), doc([], { duo: { 3: 1 } })
  ];
  bad.forEach((text, k) => assert.throws(() => compare(doc([]), text), 'Fall ' + k));
  // Dieselbe Runde unter einer neuen ID darf nicht zusätzlich dazukommen.
  const again = compare(doc([{ ...evening(1, [30])[0], id: 'neu' }]), doc(evening(1, [26])));
  assert.throws(() => again.merge(new Set(again.changes)));
});

test('Der Loader nimmt Punktestände bis 48 an, mehr nicht', () => {
  const src = read('gh-loader.js'), fn = src.slice(src.indexOf('function matchIds'), src.indexOf('// Auch das Lesen des Antwortinhalts'));
  const ids = vm.runInNewContext(`const players = new Set(${JSON.stringify(NAMES)}); ${fn}; matchIds`);
  const text = s => JSON.stringify({ cfg, matches: [{ ...evening(1, [26])[0], sets: [s] }] });
  assert.equal(ids(text([48, 0])).size, 1);
  assert.throws(() => ids(text([49, 0])));
});
