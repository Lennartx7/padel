// node --test tests/*.test.cjs — Originalcode aus der App, ohne Browser oder Netzwerk.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const read = file => readFileSync(join(__dirname, '../docs', file), 'utf8');
const source = read('index.html').split('<script type="text/plain" id="app">')[1].split('</script>')[0];
const script = new vm.Script(source.replace('/* ---------- Start ---------- */', `
  render = () => {};
  globalThis.app = { S, P, seasonMatches, viewMs, stats, unweighted, shRank, dayInfo, seasonPlan,
    playerRun, playerRecord, formWindows, seasonRecord, profileAverage,
    seasonInsights, insightSection, balanceNote, duelHtml,
    leaders, recapCards, cineData, remainingSlots, suggest, duelsLeft,
    seasonLen, seasonDone, eloRun, eloView, titleChance, preChance, serial };
`), { filename: 'docs/index.html#app' });
const names = ['Lennart', 'Steven', 'Elia', 'JB'];
const today = '2026-12-17';
const config = { season: 2, fmt: 2, length: 27, days: 9 };
const data = (matches, cfg = {}) => ({ cfg: { ...config, ...cfg }, matches });
const sum = xs => xs.reduce((a, b) => a + b, 0);
const plain = x => JSON.parse(JSON.stringify(x));
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' ≠ ' + y);

// Die Zeit lässt sich ohne Warten über Mitternacht stellen. Aktualisierungen
// nehmen denselben Weg wie ein neuer Datenstand aus dem Ergebnisabgleich.
function start(doc) {
  let day = today, refresh;
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [day + 'T12:00:00'])); }
  }
  const noop = () => {};
  const ctx = {
    Date: Clock, addEventListener: noop, ResizeObserver: class { observe() {} },
    document: {
      head: { querySelector: noop }, body: { innerHTML: '' },
      getElementById: id => id === 'data' ? { textContent: JSON.stringify(doc) } : {},
      querySelectorAll: () => [], addEventListener: noop
    },
    window: { claude: { onResults(fn) { refresh = fn; }, use: async () => null } }
  };
  script.runInNewContext(ctx, { timeout: 1000 });
  assert.equal(ctx.app.S.status, 'ok');
  assert.deepEqual(plain(ctx.app.P), names);
  return { ...ctx.app, setDay(value) { day = value; }, update(next) { refresh(JSON.stringify(next)); } };
}

function match(i, score, extra = {}) {
  const date = extra.date ?? today;
  return { id: 'm' + i, at: Date.parse(date + 'T12:00:00Z') + i, date, season: 2, n: 3,
    a: ['Lennart', 'Steven'], b: ['Elia', 'JB'], sets: [score], fun: false, ...extra };
}
const games = [match(1, [6, 2]), match(2, [1, 6]), match(3, [6, 5])];
const weights = (app, s = 2) => Array.from(app.seasonMatches(s), m => app.dayInfo().map.get(m.id).w);
const table = (app, s = 2) => app.stats(app.seasonMatches(s)).players;
const lennart = app => table(app).find(p => p.name === 'Lennart');

// Abgeschlossene Stichprobe, unabhängig von späteren Eingaben und Korrekturen.
const sample = [
  ['06', 'Lennart', [[5, 6], [6, 4], [1, 6]]],
  ['07', 'Steven',  [[6, 2], [6, 1], [6, 1]]],
  ['13', 'JB',      [[6, 2], [3, 6], [5, 6]]],
  ['15', 'Lennart', [[4, 6], [6, 3], [6, 4]]]
].flatMap(([day, partner, scores], k) => scores.map((score, i) => {
  const a = ['Elia', partner];
  return match(3 * k + i, score, { a, b: names.filter(n => !a.includes(n)),
    date: '2026-12-' + day, n: day === '15' ? 2 : 3 });
}));

test('Saison 2 bis 15.12.2026 – vier Spieltage, Reihenfolge, Siege und Games', () => {
  const app = start(data([...sample].reverse()));
  const rows = table(app);
  assert.equal(app.dayInfo().days[2].length, 4);
  assert.deepEqual(weights(app), [1, 2, 2, 1, 2, 2, 1, 2, 2, 1, 2, 2]);
  assert.deepEqual(plain(app.shRank(rows)), [1, 2, 3, 4]);
  assert.deepEqual(Array.from(rows, p => [p.name, p.m, p.w, p.rgw, p.rgw - p.rgl, p.gw, p.gd]), [
    ['Steven', 12, 8, 61,  15, 102,  27],
    ['Elia',   12, 7, 60,  13,  99,  21],
    ['Lennart',12, 5, 46, -15,  79, -19],
    ['JB',     12, 4, 47, -13,  74, -29]
  ]);
  assert.equal(app.seasonPlan(2).findIndex(d => d.next), 4);
  // Separat mit den Team-Mittelwerten und dem Game-Anteil jeder Partie berechnet.
  const expected = [942.1575789618612, 1083.6520933817962, 1079.6679373922889, 894.5223902640537];
  app.eloView().R.forEach((value, i) => near(value, expected[i]));
});

test('Ohne ×2 – eigene Reihenfolge, unveränderte Tabelle und nur Saisonmatches', () => {
  const app = start(data([...sample, match(20, [6, 0], { pre: true }),
    match(21, [0, 6], { fun: true }), match(22, [6, 0], { season: 1 })]));
  const official = app.stats(app.viewMs()).players, before = plain(official);
  const rows = app.unweighted(official);
  assert.deepEqual(Array.from(rows, p => [p.name, p.gw, p.gl, p.gd, p.weighted]), [
    ['Steven', 61, 46,  15,  27],
    ['Elia',   60, 47,  13,  21],
    ['JB',     47, 60, -13, -29],
    ['Lennart',46, 61, -15, -19]
  ]);
  assert.deepEqual(plain(official), before);
});

test('Ohne ×2 – bei gleicher Bilanz entscheiden Siege, gemeinsame Plätze bleiben erhalten', () => {
  const app = start(data(games));
  const rows = app.unweighted(table(app));
  assert.ok(rows.every(p => p.gd === 0 && p.gw === 13));
  assert.deepEqual(Array.from(rows, p => p.name), ['Lennart', 'Steven', 'Elia', 'JB']);
  assert.deepEqual(plain(app.shRank(rows)), [1, 1, 3, 3]);
});

const profile = (app, i = 0) => app.playerRun(i, app.eloView().hist[i]);

test('Spielerprofil – zwei getrennte Fünferblöcke, zehn Matches und ganze Saison ohne Gewichtung', () => {
  const app = start(data([...sample].reverse())), rows = profile(app);
  assert.deepEqual(plain(app.formWindows(rows, 5)), {
    current: { n: 5, wins: 4, gf: 28, ga: 21, net: 7 },
    previous: { n: 5, wins: 0, gf: 7, ga: 30, net: -23 }
  });
  assert.deepEqual(plain(app.formWindows(rows, 10)), {
    current: { n: 10, wins: 4, gf: 35, ga: 51, net: -16 }, previous: null
  });
  const total = app.formWindows(rows, 0).current;
  assert.deepEqual(plain(total), { n: 12, wins: 5, gf: 46, ga: 61, net: -15 });
  assert.equal(app.formWindows(rows.slice(0, 9), 5).previous, null);
  const two = app.formWindows([...rows, ...rows], 10);
  assert.equal(two.previous.n, 10);
  assert.equal(two.current.net, -16);
  assert.equal(two.previous.net, sum(rows.slice(4).concat(rows.slice(0, 2)).map(r => r.net)));
  assert.equal(lennart(app).gd, -19);
});

test('Spielerprofil – Positionen, Spieltage, knappe Spiele und Serien', () => {
  const app = start(data(sample)), r = app.playerRecord(profile(app));
  assert.deepEqual(Array.from(r.positions, p => [p.pos,p.n,p.wins,p.gf,p.ga,p.net]),
    [[1,4,0,13,24,-11],[2,4,3,19,16,3],[3,4,2,14,21,-7]]);
  assert.deepEqual(Array.from(r.days, d => d.d), [-4,-14,0,3]);
  assert.deepEqual([r.best,r.worst,r.run,r.after.wins,r.after.n,r.close.wins,r.close.n], [2,5,2,3,5,1,2]);
  near(r.winAvg, 11/5);
  near(r.lossAvg, -26/7);
  const season = app.seasonRecord(0,2);
  assert.deepEqual([season.rank,season.official,season.perMatch,season.perDay], [3,-19,-1.25,-3.75]);
  assert.equal(app.profileAverage(season.perDay), '−3,8');
});

test('Spielerprofil – Zeitreihe für alle vier Spieler passt zu jedem Zwischenstand', () => {
  const app = start(data([...sample, match(21,[4,6],{pre:true}), match(22,[0,6],{fun:true})]));
  for (const view of [2,'all']) {
    app.S.view = view;
    const ms = app.viewMs(), elo = app.eloView();
    for (let i=0; i<4; i++) {
      const rows = profile(app,i);
      assert.equal(rows.length,view === 2 ? 12 : 13);
      rows.forEach((row,k) => {
        const p = app.stats(ms.slice(0,k+1)).players.find(x=>x.i===i);
        assert.equal(row.balance,p.rgw-p.rgl);
        near(row.share,100*p.rgw/(p.rgw+p.rgl));
        near(row.elo,elo.hist[i][k].before+elo.hist[i][k].d);
      });
      const record = app.playerRecord(rows);
      assert.equal(record.days.length,4);
      assert.equal(sum(record.positions.map(r=>r.n)),12);
    }
  }
});

test('Spielerprofil – leere Saison, Gleichstand, Satzsieg und Tagesgrenze', () => {
  const app = start(data([]));
  assert.equal(app.seasonRecord(0,2),null);
  assert.equal(app.playerRecord(profile(app)).winAvg,null);
  app.update(data([match(1,[0,6],{date:'2026-12-16'}),match(2,[1,0],{sets:[[7,6],[0,6],[7,6]]})]));
  const rows = profile(app),r=app.playerRecord(rows);
  assert.equal(r.after.n,0);
  assert.equal(r.winAvg,-4);
  assert.equal(rows[1].score,'7:6 0:6 7:6');
  assert.equal(profile(app,2)[1].score,'6:7 6:0 6:7');
  assert.equal(app.seasonRecord(0,2).rank,3);
  assert.equal(app.seasonRecord(1,2).rank,3);
  app.update(data([match(1,[6,2])]));
  assert.equal(app.playerRecord(profile(app)).lossAvg,null);
  assert.equal(app.seasonRecord(0,2).rank,1);
  assert.equal(app.seasonRecord(1,2).rank,1);
});

test('Originaldaten – die drei Übergangsspiele bleiben in der Historie und außerhalb der Saison', () => {
  const doc = JSON.parse(read('data.json'));
  const ids = ['m1796404619850', 'm1796407585338', 'm1796408528917'];
  const pre = doc.matches.filter(m => ids.includes(m.id));
  assert.equal(new Set(pre.map(m => m.id)).size, 3);
  for (const m of pre) {
    assert.equal(m.date, '2026-12-04');
    assert.equal(m.season, 2);
    assert.equal(m.pre, true);
    assert.equal(m.fun, false);
  }
  const app = start(doc);
  const without = start({ ...doc, matches: doc.matches.filter(m => !ids.includes(m.id)) });
  const result = a => plain([a.seasonMatches(2), a.dayInfo().days[2], a.seasonPlan(2),
    a.stats(a.seasonMatches(2)), a.eloRun(Infinity, 2).R]);
  assert.deepEqual(result(app), result(without));
  for (const id of ids) {
    assert.equal(app.dayInfo().map.has(id), false);
    assert.equal(app.serial(app.S.matches.find(m => m.id === id)).pre, true);
  }
  app.S.view = 'all';
  assert.deepEqual(Array.from(app.viewMs(), m => m.id).filter(id => ids.includes(id)).sort(), ids);
  assert.deepEqual(Array.from(app.eloView().hist[0], h => h.m.id).filter(id => ids.includes(id)).sort(), ids);
});

test('Kennzeichen entscheidet auch bei gemischten Spielen am selben Tag', () => {
  const extra = [match(0, [0, 6], { pre: true }), match(4, [6, 0], { fun: true })];
  const app = start(data([...extra, ...games]));
  assert.deepEqual(Array.from(app.viewMs(), m => m.id), ['m1', 'm2', 'm3']);
  assert.deepEqual(weights(app), [1, 2, 2]);
  assert.deepEqual(plain(app.eloView().R), plain(start(data(games)).eloView().R));
  app.S.view = 'all';
  assert.deepEqual(Array.from(app.viewMs(), m => m.id), ['m0', 'm1', 'm2', 'm3']);
  assert.equal(app.eloView().hist[0].length, 4);
  assert.notDeepEqual(plain(app.eloView().R), plain(start(data(games)).eloView().R));
});

test('Abbruch, Wiederöffnung und Datumswechsel berechnen das erste Match neu', () => {
  const two = games.slice(0, 2);
  const app = start(data(two));
  function check(finished) {
    assert.equal(app.dayInfo().days[2][0].fin, finished);
    assert.deepEqual(weights(app), finished ? [2, 2] : [1, 2]);
    assert.equal(app.seasonLen(2), finished ? 26 : 27);
    assert.equal(lennart(app).gd, finished ? -2 : -6);
    assert.equal(app.unweighted(table(app)).find(p => p.name === 'Lennart').gd, -1);
    assert.equal(lennart(app).w, 1);
    near(app.eloView().hist[0][0].d, finished ? 32 : 16);
  }
  check(false);
  app.update(data(two, { ended: today }));
  check(true);
  app.update(data(two));
  check(false);
  app.setDay('2026-12-18');
  check(true);
});

test('Bei zwei geplanten und drei gespielten Matches gilt rückwirkend 1, 2, 2', () => {
  const three = games.map(m => ({ ...m, n: 2 }));
  const app = start(data(three.slice(0, 2)));
  assert.deepEqual(weights(app), [2, 2]);
  app.update(data(three));
  assert.deepEqual(weights(app), [1, 2, 2]);
  assert.equal(lennart(app).gd, -4);
  assert.equal(lennart(app).w, 2);
  assert.equal(app.seasonLen(2), 27);
});

test('Formatwechsel und Saisonwechsel trennen auch Spiele am selben Datum', () => {
  const old = games.map(m => ({ ...m, season: 1, id: 'old-' + m.id }));
  const app = start(data([...old, ...games]));
  assert.deepEqual(weights(app, 1), [1, 1, 1]);
  assert.deepEqual(weights(app), [1, 2, 2]);
  assert.equal(app.eloView().hist[0][0].before, 1000);
  assert.deepEqual(plain(app.eloView().R), plain(start(data(games)).eloView().R));
  assert.equal(app.eloRun().hist[0].length, 6);
  app.update(data(games, { fmt: 3, season: 3 }));
  assert.deepEqual(weights(app), [1, 1, 1]);
  assert.equal(app.seasonDone(2), true);
  assert.equal(app.seasonDone(3), false);
  assert.equal(app.viewMs().length, 0);
  assert.ok(table(app, 3).every(p => p.m === 0 && p.gd === 0));
  assert.deepEqual(plain(app.eloView().R), [1000, 1000, 1000, 1000]);
});

test('Bei gleicher Bilanz und gleichen Games entscheiden Siege, danach gibt es geteilte Plätze', () => {
  const app = start(data([match(1, [4, 6]), match(2, [5, 6]), match(3, [6, 4])]));
  const rows = table(app);
  assert.ok(rows.every(p => p.gd === 0 && p.gw === 26));
  assert.deepEqual(Array.from(rows, p => [p.name, p.w]), [['Elia', 2], ['JB', 2], ['Lennart', 1], ['Steven', 1]]);
  assert.deepEqual(plain(app.shRank(rows)), [1, 1, 3, 3]);
  app.update(data([match(1, [6, 4], { n: 2 }), match(2, [4, 6], { n: 2 })]));
  assert.deepEqual(plain(app.shRank(table(app))), [1, 1, 1, 1]);
});

test('Rückblick und Matchday zeigen die Tabellenplätze auch bei gleicher Bilanz', () => {
  const app = start(data([match(1, [4, 6]), match(2, [5, 6]), match(3, [6, 4])]));
  assert.deepEqual(Array.from(app.leaders(table(app)), p => p.name), ['Elia','JB']);
  assert.equal(app.recapCards(2)[0].h, 'Elia und JB teilen sich Platz 1');
  const film = app.cineData(2, today);
  assert.deepEqual(Array.from(film.after, p => p.rank), [3,3,1,1]);
  assert.equal(new Set(film.after.map(p => p.row)).size, 4);
  app.update(data([match(1, [6, 4], { n: 2 }), match(2, [4, 6], { n: 2 })]));
  assert.equal(app.recapCards(2)[0].h, 'Lennart, Steven, Elia und JB teilen sich Platz 1');
  assert.deepEqual(Array.from(app.cineData(2, today).after, p => p.rank), [1,1,1,1]);
});

test('Vorschau, direkte Duelle und Prognose folgen dem Spielplan ab der Vorsaison', () => {
  const app = start(data([games[0]], { season: 3, days: 1, start: 2 }));
  assert.deepEqual(plain(app.suggest([], 3)), [1,1,1]);
  assert.deepEqual(plain(app.remainingSlots(3)), [[1,1],[1,2],[1,2]]);
  assert.deepEqual(plain(app.duelsLeft(0, 2, [])), { n: 0, w: 0 });
  assert.deepEqual(plain(app.duelsLeft(0, 3, [])), { n: 3, w: 5 });
  app.update(data([games[0]], { days: 2 }));
  assert.deepEqual(plain(app.remainingSlots(2)), [[0,2],[0,2],[1,1],[1,2],[1,2]]);
  app.update(data(games.slice(0,2), { days: 2, ended: today }));
  assert.deepEqual(plain(app.remainingSlots(2)), [[1,1],[1,2],[1,2]]);
  assert.equal(app.remainingSlots(2).length, app.seasonLen(2)-2);
});

test('Satzsieg trotz negativer Games-Bilanz, Elo nach Game-Anteil', () => {
  const app = start(data([{ ...games[0], sets: [[7, 6], [0, 6], [7, 6]] }]));
  const p = lennart(app);
  assert.deepEqual([p.sw, p.sl, p.w, p.gw, p.gl, p.gd], [2, 1, 1, 14, 18, -4]);
  assert.deepEqual(plain(app.eloView().R), [996, 996, 1004, 1004]);
});

test('Korrektur bei gleicher ID, Löschung und Wiederherstellung ändern Tabelle, Elo und Prognose', () => {
  const app = start(data(games, { days: 2 }));
  const snapshot = () => plain([table(app), app.eloView().R, app.titleChance(2), app.preChance(app.S.matches.at(-1))]);
  const original = snapshot();
  const corrected = [games[0], match(2, [6, 1]), games[2]];
  app.update(data(corrected, { days: 2 }));
  const after = snapshot();
  assert.equal(lennart(app).gd, 16);
  assert.equal(lennart(app).w, 3);
  assert.notDeepEqual(after[1], original[1]);
  assert.notDeepEqual(after[2], original[2]);
  assert.notEqual(after[3], original[3]);
  app.update(data(games.slice(1), { days: 2, ended: today }));
  assert.deepEqual(weights(app), [2, 2]);
  assert.equal(app.dayInfo().map.get('m2').pos, 1);
  assert.equal(lennart(app).gd, -8);
  assert.equal(app.eloView().hist[0].length, 2);
  assert.deepEqual(plain(app.eloView().R), plain(start(data(games.slice(1), { ended: today })).eloView().R));
  app.update(data(games, { days: 2 }));
  assert.deepEqual(snapshot(), original);
});

test('Verschieben einer Partie trennt Spieltage und ordnet die Gewichte neu zu', () => {
  const app = start(data(games));
  const moved = match(3, [6, 5], { date: '2026-12-16' });
  app.update(data([games[0], games[1], moved]));
  assert.deepEqual(Array.from(app.seasonMatches(2), m => m.id), ['m3', 'm1', 'm2']);
  assert.deepEqual(Array.from(app.dayInfo().days[2], d => [d.date, d.cnt, d.fin]),
    [['2026-12-16', 1, true], [today, 2, false]]);
  assert.deepEqual(weights(app), [2, 1, 2]);
  assert.equal(lennart(app).gd, 2 + 4 - 10);
  assert.equal(app.eloView().hist[0][0].m.id, 'm3');
});

test('Titelanteile ergeben zusammen 100 Prozent und verändern die Saison nicht', () => {
  const doc = data(games.slice(0, 2), { days: 1 });
  const app = start(doc);
  const before = plain(app.S);
  const chances = app.titleChance(2);
  near(sum(chances), 1);
  assert.ok(chances.every(p => p >= 0 && p <= 1));
  assert.equal(chances[0], chances[1]);
  assert.equal(chances[2], chances[3]);
  assert.deepEqual(plain(chances), plain(start(doc).titleChance(2)));
  assert.deepEqual(plain(app.S), before);
  app.update(data(games, { days: 1 }));
  assert.equal(app.seasonDone(2), true);
  assert.equal(app.titleChance(2), null);
});

// Keine feste Matchzahl für den laufenden Datenstand. Pro Spieler aus den
// Rohdaten bilanzieren, unabhängig von der Normalisierung und den App-Caches.
test('Alle gespeicherten Saisons – Spieltage, Bilanzen, Siege und Elo unabhängig gegenrechnen', () => {
  const doc = JSON.parse(read('data.json'));
  const app = start(doc);
  // Aktuelle Daten immer nach Abschluss des letzten erfassten Spieltags prüfen.
  const last = doc.matches.map(m => m.date).sort().at(-1) ?? today;
  app.setDay(new Date(Date.parse(last) + 86400000).toISOString().slice(0, 10));
  assert.equal(new Set(doc.matches.map(m => m.id)).size, doc.matches.length);
  for (const season of new Set([doc.cfg.season, ...doc.matches.map(m => m.season)])) {
    const ms = doc.matches.filter(m => !m.pre && !m.fun && m.season === season && m.ev !== 7).sort((a, b) => a.at - b.at);
    if (doc.cfg.ame?.includes(season)) {
      const total = Object.fromEntries(names.map(name => [name, 0]));
      for (const rounds of Map.groupBy(ms, m => m.ev).values()) {
        const day = names.map(name => sum(rounds.map(m => m.sets[0][m.a.includes(name) ? 0 : 1])));
        const best = day.filter(x => x === Math.max(...day)).length;
        names.forEach((name, i) => total[name] += day[i] + (rounds.length === 3 && day[i] === Math.max(...day) ? 6 / best : 0));
      }
      for (const p of table(app, season)) near(p.total ?? 0, total[p.name]);
      continue;
    }
    const days = Map.groupBy(ms, m => m.date);
    const totals = Object.fromEntries(names.map(name => [name, { gd: 0, gw: 0, w: 0, elo: 1000 }]));
    assert.equal(app.dayInfo().days[season]?.length ?? 0, days.size);
    for (const m of ms) {
      const group = days.get(m.date);
      const simple = season < (doc.cfg.fmt ?? 2) || (group.length >= 3 && group[0] === m);
      const factor = simple ? 1 : 2;
      assert.equal(app.dayInfo().map.get(m.id).w, factor, m.id);
      const team = side => sum(side.map(n => totals[n].elo)) / 2;
      const ratings = [team(m.a), team(m.b)];
      const points = [0, 1].map(side => sum(m.sets.map(set => set[side])));
      const sets = [0, 1].map(side => m.sets.filter(set => set[side] > set[1 - side]).length);
      // Seit PR 14 gibt es Unentschieden, aber nur in einem einzelnen Satz von 1:1 bis 5:5.
      if (sets[0] === sets[1] && points[0] === points[1])
        assert.ok(m.sets.length === 1 && points[0] >= 1 && points[0] <= 5, 'Ungültiges Unentschieden bei ' + m.id);
      for (const name of names) {
        const i = m.a.includes(name) ? 0 : 1, j = 1 - i;
        const row = totals[name];
        row.gd += factor * (points[i] - points[j]);
        row.gw += factor * points[i];
        row.w += Number(sets[i] === sets[j] ? points[i] > points[j] : sets[i] > sets[j]);
        const odds = Math.exp(Math.log(10) * (ratings[i] - ratings[j]) / 400);
        row.elo += 64 * factor * (points[i] / sum(points) - odds / (1 + odds));
      }
    }
    const rows = table(app, season), elo = app.eloRun(Infinity, season);
    near(sum(elo.R), 4000);
    assert.equal(sum(rows.map(p => p.gd)), 0);
    for (const p of rows) {
      const expected = totals[p.name];
      assert.deepEqual([p.m, p.gd, p.gw, p.w], [ms.length, expected.gd, expected.gw, expected.w], p.name);
      near(elo.R[p.i], expected.elo);
      assert.equal(elo.hist[p.i].length, ms.length);
    }
  }
});

test('Spieltage nur für die unveränderte Matchliste, Konfiguration und den aktuellen Tag wiederverwenden', () => {
  const app = start(data(games.slice(0, 2)));
  const cached = app.dayInfo();
  assert.equal(app.dayInfo(), cached);
  assert.deepEqual(weights(app), [1, 2]);
  app.S.matches = app.S.matches.map(m => ({ ...m, n: 2 }));
  assert.notEqual(app.dayInfo(), cached);
  assert.deepEqual(weights(app), [2, 2]);
  app.S.matches = app.S.matches.map(m => ({ ...m, n: 3 }));
  app.S.cfg = { ...app.S.cfg, ended: today };
  assert.deepEqual(weights(app), [2, 2]);
  app.S.cfg = { ...config };
  assert.deepEqual(weights(app), [1, 2]);
  app.setDay('2026-12-18');
  assert.deepEqual(weights(app), [2, 2]);
});

// Paket 24 – fünf abgeschlossene Spieltage, unabhängig von der laufenden Saison.
const fiveDays = [...sample, ...[[6,3],[6,0],[6,2]].map((score,i) =>
  match(20+i, score, { date:'2026-12-21', a:['Elia','Steven'], b:['JB','Lennart'] }))];
const profileRows = (app, i) => app.playerRun(i, app.eloView().hist[i]);
const insights = (app, i) => plain(app.seasonInsights(profileRows(app,i), app.dayInfo().days[2] || []));

test('Hinweise zu Spielbeginn, Konstanz und Form beruhen auf gespielten Games', () => {
  const app = start(data(fiveDays));
  app.setDay('2026-12-21');
  assert.match(insights(app,0)[0].text, /5 Spieltagen.*keinen Sieg zum Auftakt und 3 Siege/);
  assert.match(insights(app,1)[0].text, /4 von 5 abgeschlossenen/);
  assert.match(insights(app,2)[0].text, /5 von 5.*2 von 5.*53,3 % auf 71,4 %/);
  assert.match(insights(app,3)[0].text, /2 von 5.*46,7 % auf 28,6 %/);
  assert.match(insights(app,3)[1].text, /3 Siege zum Auftakt und keinen Sieg/);
  for (let i=0;i<4;i++) assert.ok(insights(app,i).length<=2);
});
test('Nach Korrektur neu berechnen, pre, fun und andere Saisons ausschließen', () => {
  const app=start(data(fiveDays)), initial=insights(app,0);
  app.update(data([...fiveDays,match(31,[6,1],{pre:true}),match(32,[6,2],{fun:true}),match(33,[6,0],{season:1})]));
  assert.deepEqual(insights(app,0),initial);
  app.S.view='all';
  assert.equal(app.insightSection(profileRows(app,0)),'');
  assert.doesNotMatch(app.duelHtml(app.viewMs()),/Tabellenabstand/);
  app.S.view=null;
  app.update(data(fiveDays.slice(0,12)));
  assert.ok(!insights(app,0).some(x=>x.title==='Spielbeginn'));
  app.update(data([]));
  assert.equal(app.insightSection([]),'');
});
test('Kein Spieltagsvergleich bei offenem fünften Abend, Abschluss über Tageswechsel', () => {
  const app=start(data(fiveDays.slice(0,-1)));
  app.setDay('2026-12-21');
  assert.ok(!insights(app,0).some(x=>x.title==='Spielbeginn'));
  app.setDay('2026-12-22');
  assert.ok(insights(app,0).some(x=>x.title==='Spielbeginn'));
});
test('Keine Formmeldung bei neun Matches oder widersprüchlicher Games-Entwicklung', () => {
  const app=start(data([]));
  const rows=[...Array(5).fill([5,6]),...Array(3).fill([6,5]),[0,6],[0,6]]
    .map(([gf,ga])=>({gf,ga,win:gf>ga,m:{date:today}}));
  assert.equal(app.seasonInsights(rows,[]).length,0);
  rows[8]=rows[9]=rows[5];
  assert.equal(app.seasonInsights(rows,[]).length,0); // Nur 9,1 Prozentpunkte Unterschied.
  rows[9]={...rows[5],ga:1};
  assert.equal(app.seasonInsights(rows.slice(1),[]).length,0);
  assert.equal(app.seasonInsights(rows,[]).length,1);
});
test('Folgematches zählen nur am selben Tag und erst ab fünf Gelegenheiten', () => {
  const app=start(data([]));
  // Sowohl S-N-S als auch N-S-N haben genau ein Folgematch nach einer Niederlage.
  const groups=['SNS','SNS','NSN','NSN','NSN'].map((seq,date)=>
    [...seq].map(s=>({m:{date},win:s==='S',lost:s==='N',gf:s==='S'?6:1,ga:s==='S'?1:6})));
  const days=groups.map((_,date)=>({key:date,date,fin:true}));
  const check=n=>plain(app.seasonInsights(groups.slice(0,n).flat(),days));
  assert.ok(!check(4).some(x=>x.title==='Nach einer Niederlage'));
  const notes=check(5);
  assert.match(notes.find(x=>x.title==='Nach einer Niederlage').text,/5 von 5/);
});
test('Abstand der Games-Bilanzen ist unabhängig von der Reihenfolge im Duell', () => {
  const app=start(data(fiveDays)), players=table(app);
  const a=players.find(p=>p.name==='Lennart'), b=players.find(p=>p.name==='JB');
  assert.match(app.balanceNote(a,b,9),/Ohne ×2 liegt JB mit 2 Games vorn. Mit ×2 liegt Lennart mit 10 Games vorn/);
  assert.equal(app.balanceNote(a,b,9),app.balanceNote(b,a,9));
  assert.equal(app.balanceNote(a,b,0),'');
  assert.equal(app.balanceNote(a,{...b,gd:a.gd+2},9),'');
  assert.match(app.balanceNote(a,{...b,gd:a.gd},9),/Mit ×2 ist die Games-Bilanz gleich/);
});
