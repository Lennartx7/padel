// Saison mit rotierenden Teams (cfg.ame): jeder pro Matchday einmal mit jedem, Games-Bilanz, danach das Finale. Originalcode aus der App, ohne Browser oder Netzwerk.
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
    planShare, planSides, wOf, upset, remainingSlots, simTable, howRank, preChance, chanceOf, oddsHtml, winOf3, briefTeam, profileBody, playerRun, eloView, titleHtml, gamesLead, openSimState: () => (SIM = simFresh()),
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
// Games aus Sicht von Elias Team, in der Reihenfolge des Spielplans. Jedes zweite Match ist mit vertauschten Seiten gespeichert.
const evening = (ev, scores, n = 3, extra = {}) => scores.map(([x, y], i) => {
  const [a, b] = ORDER[ev - 1][i];
  return { id: `e${ev}r${i}`, at: Date.parse(date(ev) + 'T08:00:00Z') + i, date: date(ev), season: 3, n, ev, fun: false,
    ...(i % 2 ? { a: b, b: a, sets: [[y, x]] } : { a, b, sets: [[x, y]] }), ...extra };
});
const final = (sets, [a, b] = A, extra = {}) => ({ id: 'finale', at: Date.parse('2027-02-01T18:00:00Z'), date: '2027-02-01', season: 3, n: 3, ev: 7,
  fun: false, a, b, sets, ...extra });
const DAY = [[6, 4], [5, 6], [6, 3]];
// Der erste Matchday von Saison 3 am 29.12.2026, aus 21:27, 18:30 und 27:21 Punkten umgerechnet.
const FIRST = [[3, 6], [2, 6], [6, 3]];
// Je Paarung immer dasselbe Ergebnis, damit am Ende vier verschiedene Plätze herauskommen.
const full = () => [1, 2, 3, 4, 5, 6].flatMap(ev => evening(ev, ORDER[ev - 1].map(p => p === A ? [6, 4] : p === B ? [6, 5] : [6, 2])));
const table = (app, ms = app.seasonMatches(3)) => { const p = app.stats(ms).players, r = app.shRank(p); return plain(p.map((x, k) => [r[k], x.name, x.gd, x.w])); };

test('Der erste Matchday zählt nach Games-Bilanz, geteilte Plätze bleiben geteilt', () => {
  const app = start(evening(1, FIRST));
  assert.deepEqual(table(app).sort(), [[1, 'Steven', 10, 3], [2, 'JB', -2, 1], [3, 'Elia', -4, 1], [3, 'Lennart', -4, 1]]);
});

test('Alle Matches zählen einfach, auch bei 60 Minuten, und einen Bonus gibt es nicht', () => {
  const app = start([...evening(1, DAY), ...evening(2, DAY, 2)]);
  assert.ok(app.seasonMatches(3).every(m => app.wOf(m) === 1));
  const players = app.stats(app.seasonMatches(3)).players;
  assert.equal(players.reduce((sum, p) => sum + p.gd, 0), 0);
  assert.ok(players.every(p => p.gd === p.rgw - p.rgl && !('bonus' in p) && !('total' in p)));
});

test('Der Spielplan: jede Paarung ist zweimal als erstes, zweites und drittes Match dran', () => {
  const order = [];
  for (let ev = 1; ev <= 6; ev++) {
    const app = start([1, 2, 3, 4, 5, 6].slice(0, ev - 1).flatMap(k => evening(k, DAY)));
    const open = app.ameOpen(3);
    assert.equal(open.ev, ev);
    assert.deepEqual(plain(app.suggest(app.seasonMatches(3), 3)), plain(open.miss));
    order.push(open.miss.map(p => 'ABC'[p]).join(''));
  }
  assert.deepEqual(order, ['ABC', 'BCA', 'CAB', 'CBA', 'ACB', 'BAC']);
});

test('Ein fehlendes Match bleibt offen, bis es gespielt ist, und gehört dann zu seinem Matchday', () => {
  const late = { ...evening(2, DAY)[2], date: date(3), at: Date.parse(date(3) + 'T17:00:00Z') };
  const before = start([...evening(1, DAY), ...evening(2, DAY.slice(0, 2))]);
  assert.deepEqual(plain(before.ameOpen(3)), { ev: 2, miss: [0], played: 2 });
  assert.deepEqual(plain(before.seasonPlan(3).map(d => d.state)), ['done', 'now', 'plan', 'plan', 'plan', 'plan']);
  const after = start([...evening(1, DAY), ...evening(2, DAY.slice(0, 2)), late, ...evening(3, DAY.slice(0, 1))]);
  assert.deepEqual(plain(after.dayInfo().days[3].map(d => [d.no, d.cnt, d.fin])), [[1, 3, true], [2, 3, true], [3, 1, false]]);
  assert.equal(after.dayInfo().days[3][1].date, date(2));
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
  assert.deepEqual(table(app).map(r => r[0]), [1, 2, 3, 4]);
  const pairs = app.finalPairs(3);
  assert.equal(pairs.length, 1);
  const team = app.PAIRS[pairs[0]].find(t => t.includes(NAMES.indexOf(names[0])));
  assert.deepEqual(plain(team.map(i => NAMES[i])).sort(), [names[0], names[3]].sort());
  const even = start([1, 2, 3, 4, 5, 6].flatMap(ev => evening(ev, [[5, 5], [5, 5], [5, 5]])));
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

test('Ein langer Match-Tie-Break im Finale geht beim Laden nicht verloren', () => {
  const app = start([...full(), final([[6, 1], [4, 6], [24, 22]])]);
  assert.deepEqual(plain(app.S.matches.at(-1).sets), [[6, 1], [4, 6], [24, 22]]);
});

test('Eintragen: nur offene Paarungen, dieselben Ergebnisregeln wie bisher', () => {
  const app = start(evening(1, DAY.slice(0, 1)), {}, date(1));
  const second = app.entry({ pair: 1, sets: [[6, 3]] });
  assert.equal(second.check.ok, true);
  assert.deepEqual([second.draft.doc.ev, second.draft.doc.n, second.draft.doc.season, second.draft.label], [1, 3, 3, 'Match 2']);
  // Paarung 0 war schon dran, vorgeschlagen wird deshalb die nächste offene.
  assert.equal(app.entry({ pair: 0, sets: [[6, 3]] }).E.pair, 1);
  for (const s of [[5, 5], [7, 6], [7, 5], [0, 6], [5, 3], [1, 0]]) assert.equal(app.entry({ pair: 1, sets: [s] }).check.ok, true, String(s));
  for (const s of [[26, 22], [6, 6], [0, 0], [7, 4], [8, 6], [null, null], [6, null]]) assert.equal(app.entry({ pair: 1, sets: [s] }).check.ok, false, String(s));
  // Ein Match ist ein Satz, sonst würde es mehr zählen als die anderen.
  assert.equal(app.entry({ pair: 1, sets: [[6, 3], [6, 3]] }).draft.doc.sets.length, 1);
});

test('Finale eintragen: Teams aus der Tabelle, danach beginnt wieder eine Saison mit rotierenden Teams', () => {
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
  const next = start([...full(), final([[6, 4], [6, 3]])], {}, '2027-02-10').entry({ sets: [[6, 2]] });
  assert.deepEqual([next.draft.full, next.draft.doc.season, next.draft.doc.ev, next.E.pair], [true, 4, 1, 0]);
  assert.deepEqual(plain(next.draft.cfg.ame), [3, 4]);
});

test('Ändern behält Matchday, Länge und Seite, Spaßmatches laufen daneben', () => {
  const app = start(evening(1, DAY));
  const e = app.entry({ edit: 'e1r0', season: 3, pair: 0, sets: [[6, 5]], date: date(1) });
  assert.deepEqual([e.check.ok, e.draft.doc.ev, e.draft.doc.n], [true, 1, 3]);
  const fun = app.entry({ fun: true, pair: 0, sets: [[6, 4]] });
  assert.deepEqual([fun.check.ok, fun.draft.doc.ev, fun.draft.label], [true, undefined, 'Spaßmatch']);
});

test('Die Punkte vor der Umrechnung bleiben am Match, bis jemand das Ergebnis ändert', () => {
  const docs = evening(1, FIRST).map((m, i) => ({ ...m, pts: [[21, 27], [30, 18], [27, 21]][i] })), app = start(docs);
  assert.deepEqual(plain(app.S.matches.map(m => app.serial(m).pts)), [[21, 27], [30, 18], [27, 21]]);
  const edit = sets => app.entry({ edit: 'e1r0', season: 3, pair: 0, sets, date: date(1) }).draft.doc.pts;
  assert.deepEqual(plain(edit([[3, 6]])), [21, 27]);
  assert.equal(edit([[4, 6]]), undefined);
  for (const pts of [[21], ['21', 27], 48, [-1, 2]]) assert.equal('pts' in start([{ ...docs[0], pts }]).S.matches[0], false, String(pts));
});

test('Gespeicherte Matches und das Finale kommen unverändert zurück', () => {
  const docs = [...evening(1, FIRST), final([[6, 4], [4, 6], [10, 8]])], app = start(docs);
  assert.deepEqual(plain(app.S.matches.map(app.serial)), docs.map(d => plain(app.serial({ ...d, a: d.a.map(n => NAMES.indexOf(n)), b: d.b.map(n => NAMES.indexOf(n)) }))));
  assert.equal(app.serial(app.S.matches[0]).ev, 1);
});

test('Gesamt zählt alle Matches der Saison und das Finale mit', () => {
  const old = { id: 'alt', at: 1, date: '2026-12-15', season: 2, n: 3, fun: false, a: ['Elia', 'JB'], b: ['Lennart', 'Steven'], sets: [[6, 2]] };
  const app = start([old, ...full(), final([[6, 4], [6, 3]])]);
  app.S.view = 'all';
  assert.equal(app.viewMs().length, 20);
  assert.equal(app.eloRun().hist[0].length, 20);
});

test('Die Elo rechnet mit dem Game-Anteil wie in jeder Saison', () => {
  const h = start(evening(1, [[6, 4]])).eloRun(Infinity, 3).hist[2][0];
  assert.equal(h.act, .6);
  assert.ok(Math.abs(h.d - 64 * .1) < 1e-9);
});

test('Titelchance und Simulator rechnen mit den drei Paarungen je Matchday', () => {
  const app = start([...evening(1, DAY), ...evening(2, DAY.slice(0, 1))], {}, date(2));
  const slots = plain(app.remainingSlots(3));
  assert.deepEqual(slots.slice(0, 5), [[2, 1], [0, 1], [2, 1], [0, 1], [1, 1]]);
  assert.equal(slots.length, 14);
  assert.ok(Math.abs(app.titleChance(3).reduce((x, y) => x + y) - 1) < 1e-9);
  assert.deepEqual(plain(app.simDays().map(d => [d.no, d.cnt, d.size, d.pairs])), [[2, 1, 3, [1, 2, 0]], [3, 0, 3, [2, 0, 1]], [4, 0, 3, [2, 1, 0]], [5, 0, 3, [0, 2, 1]], [6, 0, 3, [1, 0, 2]]]);
  // Der ganze Rest 6:0 für das Team vorn: dieselbe Tabelle wie mit echten Matches.
  const sim = app.openSimState();
  sim.days.forEach(d => { for (let p = d.cnt; p < d.size; p++) d.sc[p] = [6, 0]; });
  const rest = sim.days.flatMap(d => d.pairs.slice(d.cnt).map((p, k) => { const [a, b] = app.planSides(p).map(t => t.map(i => NAMES[i]));
    return { id: `s${d.no}-${k}`, at: Date.parse(date(d.no) + 'T20:00:00Z') + k, date: date(d.no), season: 3, n: 3, ev: d.no, fun: false, a, b, sets: [[6, 0]] }; }));
  const real = start([...evening(1, DAY), ...evening(2, DAY.slice(0, 1)), ...rest]);
  assert.deepEqual(plain(app.simTable(sim.days).players.map(p => [p.name, p.gd, p.gw, p.w])), plain(real.stats(real.seasonMatches(3)).players.map(p => [p.name, p.gd, p.gw, p.w])));
});

test('Wurde ein Matchday außer der Reihe gespielt, bleiben für Simulator und Titelchance die fehlenden Paarungen', () => {
  const [, second] = evening(1, DAY), app = start([second], {}, date(1));
  assert.deepEqual(plain(app.simDays()[0].pairs), [1, 0, 2]);
  assert.deepEqual(plain(app.remainingSlots(3)).slice(0, 2), [[0, 1], [2, 1]]);
});

test('Ziele, Saisontitel und Überraschung gibt es wieder', () => {
  const app = start(evening(1, DAY));
  assert.match(app.goalsHtml(app.seasonMatches(3), [1, 2, 0]), /Games/);
  assert.doesNotMatch(app.goalsHtml(app.seasonMatches(3), [1, 2, 0]), /x2|doppelt|NaN|undefined/);
  // Lennart und JB stehen sich in zwei Matches mit verschiedenen Partnern gegenüber, der Rückstand gilt also nicht für ein festes Team.
  const next = start(evening(1, FIRST)), goals = next.goalsHtml(next.seasonMatches(3), [1, 2, 0]);
  assert.match(goals, /überholt JB, wenn Lennart in den 2 direkten Duellen zusammen 2 Games mehr holt als JB, zum Beispiel 6:5 und 6:5/);
  assert.match(goals, /bleibt vor JB, solange JB in den 2 direkten Duellen zusammen höchstens 5 Games mehr holt als Steven/);
  assert.match(next.goalsHtml(next.seasonMatches(3), [2, 0], 1), /überholt JB, wenn Lennart und Steven 2 Games mehr holen als Elia und JB, zum Beispiel 6:4/);
  const strong = [1, 2, 3].flatMap(ev => evening(ev, ORDER[ev - 1].map(p => p === C ? [6, 0] : [5, 5])));
  const end = start([...strong, ...evening(4, [[0, 6]])]);
  assert.equal(end.upset(end.S.matches.at(-1)), true);
  assert.ok(start(full()).titlesFor(3).length > 0);
});

test('Rückblick und Zusammenfassung zeigen die Games-Bilanz und beide Titel', () => {
  const app = start([...full(), final([[6, 4], [6, 3]])]), rows = table(app), cards = app.recapCards(3);
  assert.equal(cards[0].h, `${rows[0][1]} gewinnt Saison 3`);
  assert.equal(cards[0].v, '+' + rows[0][2]);
  assert.equal(cards[1].k, 'Finalsieger');
  assert.equal(cards[1].h, 'Elia und JB gewinnen das Finale');
  assert.doesNotMatch(JSON.stringify(cards), /Runde|Tagessieg|NaN|undefined/);
  const one = start(evening(1, FIRST)), cine = one.cineData(3, 'A1');
  assert.deepEqual(plain(cine.after.map(x => [x.rank, x.gd])), [[3, -4], [1, 10], [3, -4], [2, -2]]);
  assert.equal(cine.n, 1);
});

test('Der geteilte Plan nennt drei Matches mit wechselnden Teams', () => {
  const app = start(evening(1, FIRST));
  app.S.planSug = app.suggest(app.seasonMatches(3), 3);
  const { text } = app.planShare();
  assert.match(text, /Matchday 2/);
  assert.match(text, /Match 4\b.*Elia und Lennart gegen JB und Steven/);
  assert.match(text, /Match 6\b.*Elia und JB gegen Lennart und Steven/);
  assert.doesNotMatch(text, /Punkte|Runde|doppelt|einfach/);
});

// Sechs Abende im alten Format: feste Paarung je Abend, das zweite und dritte Match zählen doppelt.
const before = () => [A, B, C, A, B, C].flatMap(([a, b], d) => DAY.map((s, i) => ({ id: `alt${d}${i}`, date: `2026-12-${10 + d}`,
  at: Date.parse(`2026-12-${10 + d}T18:00:00Z`) + i, season: 2, n: 3, fun: false, a, b, sets: [s] })));

test('Eine beendete Saison hat so viele Matchdays, wie gespielt wurden', () => {
  const app = start([...before(), ...evening(1, FIRST)]);
  assert.deepEqual(plain(app.seasonPlan(2).map(d => d.state)), Array(6).fill('done'));
  app.S.view = 2;
  assert.match(app.howRank(), /In Saison 2 zählt das erste Match[\s\S]*bei 6 Matchdays ein Sechstel der Saison/);
  // Auch eine früher beendete Saison mit rotierenden Teams.
  assert.equal(start([1, 2].flatMap(ev => evening(ev, DAY)), { season: 4, ame: [3, 4] }).seasonPlan(3).length, 2);
});

test('Das Profil erwähnt ×2 nur in Ansichten, in denen Matches doppelt zählen', () => {
  const app = start([...before(), ...evening(1, FIRST), ...evening(2, DAY)]);
  const body = view => { app.S.view = view; const ms = app.viewMs(), E = app.eloView();
    return app.profileBody(0, app.playerRun(0, E.hist[0]), app.stats(ms), ms, E).replace(/<section[^>]*><h3>Saisonvergleich[\s\S]*?<\/section>/, ''); };
  assert.doesNotMatch(body(null), /×2|x2|Gewicht|gewichtet|Doppelwertung/);
  for (const view of [2, 'all']) assert.match(body(view), /Ohne ×2[\s\S]*ohne ×2[\s\S]*mit den Gewichten der Tabelle/);
});

test('Der Satz unter der Überschrift trennt gespielte und gewertete Games', () => {
  const app = start([]), p = { name: 'Steven', gw: 291, gl: 196, rgw: 195, rgl: 137, gd: 95 };
  assert.equal(app.gamesLead(p, true, ' in 42 Matches'), 'Steven hat in 42 Matches 195:137 Games gespielt, mit doppelt zählenden Matches 291:196. Das ist eine Games-Bilanz von +95.');
  assert.equal(app.gamesLead({ ...p, gw: 18, gl: 8, gd: 10 }, false), 'Steven hat 18 Games gewonnen und 8 verloren, das ist eine Games-Bilanz von +10.');
});

// Elia und Steven liegen gleichauf, das fehlende Match der Paarung A entscheidet zwischen ihnen. Elias Siege sind jünger, deshalb hat Elias Team die höhere Elo.
const decider = () => { const late = { [A]: [[0, 6], [0, 6], [5, 5], [6, 0], [6, 0]], [B]: [[0, 6], [0, 6], [0, 6], [6, 0], [6, 0], [6, 0]] }, n = {};
  return [1, 2, 3, 4, 5, 6].flatMap(ev => evening(ev, ORDER[ev - 1].map(p => p === C ? [6, 0] : late[p][n[p] = (n[p] ?? -1) + 1] ?? [0, 0]))).filter(m => m.id !== 'e6r1'); };
const team = (app, names) => names.map(n => app.P.indexOf(n)), chance = (app, [a, b], fin) => app.chanceOf(team(app, a), team(app, b), app.eloRun().R, fin);

test('Die Siegchance passt zur Titelchance, wenn das letzte Match den Titel entscheidet', () => {
  const app = start(decider()), elia = app.titleChance(3)[app.P.indexOf('Elia')], c = chance(app, A);
  assert.ok(c > .6, 'Elias Team ist Favorit: ' + c);
  assert.ok(Math.abs(elia - c) < .015, `Titelchance ${elia}, Siegchance ${c}`);
});

test('Beide Siegchancen ergeben zusammen 100 Prozent, gleich starke Teams haben 50 zu 50', () => {
  const app = start(full());
  for (const p of [A, B, C]) assert.ok(Math.abs(chance(app, p) + chance(app, [p[1], p[0]]) - 1) < 1e-12);
  assert.ok(Math.abs(app.preChance(app.S.matches[0]) - .5) < 1e-12);
});

test('Die Siegchance im Finale gilt für zwei Gewinnsätze', () => {
  // Wie stark die Teams wirklich sind, ist für alle Sätze gleich ungewiss. Deshalb steigt die Chance weniger als bei drei unabhängigen Sätzen.
  const plan = start(full()), one = chance(plan, C), fin = chance(plan, C, true);
  assert.ok(one > .8 && fin > one && fin < plan.winOf3(one) - .005, `ein Satz ${one}, Finale ${fin}`);
  const played = start([...full(), final([[6, 4], [6, 3]], C)]);
  assert.ok(Math.abs(played.preChance(played.S.matches.at(-1)) - fin) < 1e-12);
  const pair = plan.PAIRS.findIndex(([a, b]) => [a, b].some(t => String(plain(t).sort()) === String(team(plan, C[0]).sort())));
  assert.match(plan.oddsHtml(pair, true), new RegExp(`Siegchance ${Math.round(fin * 100)} zu ${100 - Math.round(fin * 100)}<`));
});

test('Ziele für einen späteren Matchday sprechen nicht von heute', () => {
  const lead = [1, 2, 3, 4, 5].flatMap(ev => evening(ev, ORDER[ev - 1].map(p => p === A ? [0, 6] : [6, 0])));
  const app = start(lead), goals = app.goalsHtml(app.seasonMatches(3), [1, 0, 2], 0, 'Ziel für Matchday 6');
  assert.match(goals, /an diesem Matchday/);
  assert.doesNotMatch(goals, /[Hh]eute/);
  assert.doesNotMatch(app.goalsHtml(app.seasonMatches(3), [1], 2, 'Ziel für Matchday 5'), /[Hh]eute|Abend/);
});

test('Bei gleicher Titelchance gilt die Reihenfolge der Tabelle', () => {
  // Steven ist nicht mehr einzuholen, dahinter haben alle 0 Prozent.
  const app = start([1, 2, 3, 4, 5].flatMap(ev => evening(ev, ORDER[ev - 1].map(p => p === A ? [2, 6] : p === B ? [1, 6] : [6, 0]))));
  const shown = [...app.titleHtml().matchAll(/<span>(\w+)<\/span>/g)].map(x => x[1]);
  assert.match(app.titleHtml(), /100 %[\s\S]*0 %[\s\S]*0 %[\s\S]*0 %/);
  assert.deepEqual(shown, plain(app.stats(app.seasonMatches(3)).players.map(p => p.name)));
});

test('Kurz gesagt: ein einzelnes Match braucht kein jeweils', () => {
  const app = start(evening(1, FIRST)), m = app.S.matches[0], one = { m: 1, wt: 1, rgw: 3, rgl: 6 };
  assert.match(app.briefTeam([2, 3], [0, 1], one, [{ m }])[0], /ein Match an einem Matchday, und zwar gegen Lennart und Steven\./);
});

test('Ohne Angabe in cfg.ame bleibt alles beim Alten, ungültige Angaben werden nicht übernommen', () => {
  for (const ame of [{ 3: 1 }, ['3'], [0], [3, 3], 3, null]) assert.equal(start([], { ame }).isAme(3), false);
  const old = start([], { ame: undefined });
  assert.equal(old.isAme(3), false);
  assert.equal(old.seasonPlan(3).length, 9);
});

test('Sicherungen: gültige Saisons lassen sich wiederherstellen, widersprüchliche nicht', () => {
  const app = start([]), ctx = { window: {} };
  vm.runInNewContext(read('restore.js'), ctx);
  const doc = (matches, extra = {}) => JSON.stringify({ cfg: { ...cfg, ...extra }, matches });
  const compare = (a, b) => ctx.window.PadelRestore.compare(a, b, NAMES, app.setErr);
  const days = full(), all = [...days, final([[6, 4], [4, 6], [10, 8]])];
  assert.equal(compare(doc(days), doc(all)).changes.length, 1);
  assert.equal(compare(doc(all), doc([...days, final([[6, 4], [3, 4]])])).changes.length, 1);
  assert.equal(compare(doc([]), doc(evening(1, DAY, 3, { pts: [24, 24] }))).changes.length, 3);
  const bad = [
    doc(evening(1, DAY, 3, { ev: 8 })), doc(evening(1, DAY, 3, { ev: undefined })),
    doc(evening(1, DAY), { ame: undefined }), doc(evening(1, DAY, 3, { fun: true })),
    doc([...evening(1, DAY.slice(0, 1)), { ...evening(1, DAY)[0], id: 'doppelt' }]), doc(evening(1, DAY, 3, { pts: [24] })),
    doc([{ ...evening(1, DAY)[0], sets: [[26, 22]] }]), doc([{ ...evening(1, DAY)[0], sets: [[6, 4], [6, 4]] }]),
    doc([...days, final([[6, 4], [4, 6]])]), doc([...days, final([[6, 4]]), final([[6, 4]], A, { id: 'zwei' })]),
    doc([], { ame: [4] }), doc([], { ame: [3, 3] }), doc([], { ame: 3 }), doc([], { duo: { 3: 1 } })
  ];
  bad.forEach((text, k) => assert.throws(() => compare(doc([]), text), 'Fall ' + k));
  // Dieselbe Paarung unter einer neuen ID darf nicht zusätzlich dazukommen.
  const again = compare(doc([{ ...evening(1, DAY)[0], id: 'neu' }]), doc(evening(1, [[6, 2]])));
  assert.throws(() => again.merge(new Set(again.changes)));
});
