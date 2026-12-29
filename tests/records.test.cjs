// Rekorde über alle Saisons. Originalcode aus der App, ohne Browser oder Netzwerk.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const source = readFileSync(join(__dirname, '../docs/index.html'), 'utf8').split('<script type="text/plain" id="app">')[1].split('</script>')[0];
const script = new vm.Script(source.replace('/* ---------- Start ---------- */', `
  render = () => {};
  globalThis.app = { S, records, recordsHtml, titleTags };
`), { filename: 'docs/index.html#app' });
const today = '2026-12-17';
const EL = ['Elia', 'Lennart'], JS = ['JB', 'Steven'], ES = ['Elia', 'Steven'], JL = ['JB', 'Lennart'], EJ = ['Elia', 'JB'], LS = ['Lennart', 'Steven'];

function start(matches, cfg = {}, now = today) {
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now + 'T12:00:00'])); } }
  const noop = () => {};
  const doc = JSON.stringify({ cfg: { season: 2, fmt: 2, length: 27, days: 9, ...cfg }, matches });
  const ctx = {
    Date: Clock, addEventListener: noop, ResizeObserver: class { observe() {} },
    document: { head: { querySelector: noop }, body: { innerHTML: '' }, getElementById: id => id === 'data' ? { textContent: doc } : {},
      querySelectorAll: () => [], addEventListener: noop },
    window: { claude: { onResults() {}, use: async () => null } }
  };
  script.runInNewContext(ctx, { timeout: 1000 });
  assert.equal(ctx.app.S.status, 'ok');
  return ctx.app;
}
// Ein Matchday: [Team a, Team b, Games a, Games b].
let id = 0;
const day = (date, list, extra = {}) => list.map(([a, b, x, y], k) => ({ id: 'm' + ++id, at: Date.parse(date + 'T18:00:00Z') + k, date,
  season: 2, n: 3, a, b, sets: [[x, y]], fun: false, ...extra }));
const names = t => t.map(i => ['Lennart', 'Steven', 'Elia', 'JB'][i]).sort().join('+');
const find = (app, title, group) => {
  const r = app.records()[group].find(x => x.t === title);
  return r && { show: r.show, hold: Array.from(r.hold, h => [names(h.t), h.when, h.live]), rest: Array.from(r.rest, x => [names(x.t), x.show]) };
};
const solo = (app, title) => find(app, title, 'solo'), duo = (app, title) => find(app, title, 'duo');

test('Unentschieden beendet die Siegesserie, aber nicht die Serie ohne Niederlage', () => {
  const app = start([
    ...day('2026-12-07', [[LS, EJ, 6, 2], [LS, EJ, 6, 3], [LS, EJ, 5, 5]]),
    ...day('2026-12-14', [[JS, EL, 6, 4], [JS, EL, 4, 6], [JS, EL, 6, 1]])
  ]);
  assert.deepEqual(solo(app, 'Längste Siegesserie'), { show: '2', hold: [['Lennart', 'am 7. Dezember', false], ['Steven', 'am 7. Dezember', false]], rest: [['Elia', '1'], ['JB', '1']] });
  // Steven: Sieg, Sieg, Unentschieden, Sieg.
  assert.deepEqual(solo(app, 'Am längsten ungeschlagen').hold, [['Steven', 'vom 7. bis 14. Dezember', false]]);
  assert.equal(solo(app, 'Am längsten ungeschlagen').show, '4');
});

test('Eine laufende Serie geht über Saisons und Übergangsmatches, Spaßmatches fehlen', () => {
  const app = start([
    ...day('2026-06-19', [[EL, JS, 6, 5], [ES, JL, 6, 2]], { season: 1 }),
    ...day('2026-12-04', [[EJ, LS, 6, 0]], { pre: true }),
    ...day('2026-12-05', [[JL, ES, 6, 0]], { fun: true }),
    ...day('2026-12-07', [[ES, JL, 6, 1]])
  ]);
  assert.deepEqual(solo(app, 'Längste Siegesserie').hold, [['Elia', 'seit dem 19. Juni', true]]);
  assert.equal(solo(app, 'Längste Siegesserie').show, '4');
  assert.deepEqual(duo(app, 'Längste Siegesserie zusammen').hold, [['Elia+Steven', 'seit dem 19. Juni', true]]);
});

test('Bei Gleichstand teilen sich alle den Rekord, Wiederholungen nennen das letzte Mal', () => {
  const app = start([
    ...day('2026-11-02', [[ES, JL, 6, 1], [ES, JL, 6, 2], [ES, JL, 1, 6]]),
    ...day('2026-12-07', [[ES, JL, 6, 1], [ES, JL, 6, 2], [ES, JL, 5, 6]])
  ]);
  const r = solo(app, 'Längste Siegesserie');
  assert.deepEqual(r.hold, [['Elia', 'zuletzt am 7. Dezember', false], ['Steven', 'zuletzt am 7. Dezember', false]]);
  // Beim höchsten Sieg führt das 6:1 vor dem 5:0, weil das Duo mehr Games gewonnen hat.
  const app2 = start(day('2026-12-07', [[ES, JL, 5, 0], [ES, JL, 6, 1], [JL, ES, 6, 2]]));
  assert.equal(duo(app2, 'Höchster Sieg').show, '6:1');
  assert.deepEqual(duo(app2, 'Höchster Sieg').rest, [['JB+Lennart', '6:2']]);
});

test('Perfekter Matchday: mindestens zwei Matches, alle gewonnen und abgeschlossen', () => {
  const app = start([
    ...day('2026-12-01', [[ES, JL, 6, 1]]),
    ...day('2026-12-07', [[ES, JL, 6, 1], [ES, JL, 6, 2]]),
    ...day('2026-12-14', [[LS, EJ, 6, 1], [LS, EJ, 6, 2], [LS, EJ, 5, 5]]),
    ...day(today, [[JS, EL, 6, 1], [JS, EL, 6, 2]])
  ]);
  const r = solo(app, 'Perfekte Matchdays');
  assert.equal(r.show, '1');
  assert.deepEqual(r.hold, [['Elia', 'am 7. Dezember', false], ['Steven', 'am 7. Dezember', false]]);
  assert.deepEqual(r.rest, [['JB', '0'], ['Lennart', '0']]);
});

test('Das Finale zählt für Serien, aber nicht für höchsten Sieg und perfekte Matchdays', () => {
  const round = day('2026-12-07', [[EJ, LS, 6, 3], [EL, JS, 6, 4], [ES, JL, 6, 5]], { ev: 1 });
  const final = { ...day('2026-12-14', [[ES, JL, 6, 0]], { ev: 7 })[0], sets: [[6, 0], [6, 0]] };
  const app = start([...round, final], { ame: [2] });
  assert.equal(solo(app, 'Längste Siegesserie').show, '4');
  assert.equal(solo(app, 'Perfekte Matchdays').show, '1');
  assert.equal(duo(app, 'Höchster Sieg').show, '6:3');
});

test('Knappe Siege und Siege nach einer Niederlage', () => {
  const app = start([
    ...day('2026-12-07', [[EL, JS, 6, 5], [EL, JS, 5, 6], [EL, JS, 6, 5]]),
    ...day('2026-12-14', [[JS, EL, 6, 2]])
  ]);
  assert.deepEqual(solo(app, 'Knappe Siege'), { show: '2', hold: [['Elia', '2 von 3 knappen Matches gewonnen', false], ['Lennart', '2 von 3 knappen Matches gewonnen', false]], rest: [['JB', '1'], ['Steven', '1']] });
  assert.deepEqual(solo(app, 'Comebacks').hold, [['JB', 'zuletzt am 14. Dezember', false], ['Steven', 'zuletzt am 14. Dezember', false]]);
  assert.deepEqual(solo(app, 'Comebacks').rest, [['Elia', '1'], ['Lennart', '1']]);
});

test('Siegquote eines Duos gilt ab sechs gemeinsamen Matches, ein Unentschieden ist kein Sieg', () => {
  const list = [[EL, JS, 6, 2], [EL, JS, 6, 2], [EL, JS, 6, 2], [EL, JS, 6, 2], [EL, JS, 5, 5]];
  const five = [...day('2026-12-07', list), ...day('2026-12-08', [[ES, JL, 6, 1]])];
  assert.equal(duo(start(five), 'Höchste Siegquote'), undefined);
  const six = start([...five, ...day('2026-12-14', [[JS, EL, 6, 1]])]);
  assert.deepEqual(duo(six, 'Höchste Siegquote'), { show: '67 %', hold: [['Elia+Lennart', '4 von 6 Matches gewonnen', false]], rest: [['JB+Steven', '17 %']] });
});

test('Ohne passende Ergebnisse gibt es keinen Rekord', () => {
  assert.match(start([]).recordsHtml(), /Noch keine Matches/);
  const one = start(day('2026-12-07', [[ES, JL, 5, 5]]));
  assert.deepEqual([one.records().solo.length, one.records().duo.length], [0, 0]);
  assert.match(one.recordsHtml(), /Noch keine Rekorde/);
});

test('Ein anderes Jahr steht beim Datum dabei', () => {
  const app = start([
    ...day('2026-12-28', [[ES, JL, 6, 1], [ES, JL, 6, 2]]),
    ...day('2027-01-04', [[ES, JL, 6, 3], [ES, JL, 5, 6]])
  ], {}, '2027-01-10');
  assert.equal(solo(app, 'Längste Siegesserie').hold[0][1], 'vom 28. Dezember 2026 bis 4. Januar');
  assert.equal(duo(app, 'Höchster Sieg').hold[0][1], 'am 28. Dezember 2026 gegen JB und Lennart');
});

test('Die Anzeige nennt Inhaber, Verfolger und Zählweise', () => {
  const html = start([
    ...day('2026-12-07', [[ES, JL, 6, 1], [ES, JL, 6, 2]]),
    ...day('2026-12-14', [[ES, JL, 6, 0]])
  ]).recordsHtml().replace(/<[^>]+>/g, '');
  assert.match(html, /3 Matches seit dem 7\. Dezember/);
  assert.match(html, /läuft noch/);
  assert.match(html, /JB 0, Lennart 0/);
  assert.match(html, /mindestens 6 gemeinsame Matches/);
  assert.doesNotMatch(html, /undefined|NaN|Infinity/);
  // Hinweise auf Finale und Übergangsmatches erscheinen nur, wenn es sie gibt.
  assert.doesNotMatch(html, /Finale|Übergangsmatches/);
});

test('Das Profil nennt gewonnene Saisons und Finals', () => {
  const s1 = day('2026-06-19', [[ES, JL, 6, 1], [EJ, LS, 6, 5]], { season: 1 });
  const round = day('2026-12-07', [[EJ, LS, 6, 3], [EL, JS, 6, 4], [ES, JL, 6, 5]], { ev: 1 });
  const final = { ...day('2026-12-14', [[JL, ES, 6, 0]], { ev: 7 })[0], sets: [[6, 0], [6, 0]] };
  const app = start([...s1, ...round, final], { season: 3, ame: [2] });
  app.S.view = 'all';
  assert.match(app.titleTags(2), /Sieger, Saison 1<.*Sieger, Saison 2</);
  assert.match(app.titleTags(0), /Finalsieger, Saison 2</);
  assert.doesNotMatch(app.titleTags(0), />Sieger/);
  // Eine laufende Saison hat noch keinen Sieger.
  const live = start(s1, { season: 1 });
  assert.doesNotMatch(live.titleTags(2), />Sieger/);
});

test('Eine Saison mit festen Teams gewinnt das Team', () => {
  const app = start([...day('2026-12-07', [[EL, JS, 6, 1], [EL, JS, 6, 2]]), ...day('2026-12-08', [[EL, JS, 6, 1], [EL, JS, 6, 2]])], { season: 3, duo: { 2: 1 } });
  app.S.view = 'all';
  assert.match(app.titleTags(0), />Sieger, Saison 2</);
  assert.doesNotMatch(app.titleTags(1), />Sieger/);
});
