// Americano-Saison im Browser: starten, Runden und Finale eintragen, alle Ansichten ansehen. Alle HTTP-Ziele werden lokal simuliert.
const assert = require('node:assert/strict');
const { open, fits } = require('./duo-browser.cjs');
const A = [['Elia', 'JB'], ['Lennart', 'Steven']], B = [['Elia', 'Lennart'], ['JB', 'Steven']], C = [['Elia', 'Steven'], ['JB', 'Lennart']];
const ORDER = [[A, B, C], [B, C, A], [C, A, B], [C, B, A], [A, C, B], [B, A, C]];
const SCORES = [[22, 25, 27], [25, 30, 20], [24, 24, 24], [29, 26, 21], [23, 28, 25], [26, 22, 31]];
const evening = (ev, count = 3) => ORDER[ev - 1].slice(0, count).map(([a, b], i) => {
  const date = `2027-01-${String(4 * ev).padStart(2, '0')}`, n = ev === 2 ? 2 : 3, x = n === 2 ? SCORES[1][i] - 8 : SCORES[ev - 1][i];
  return { id: `e${ev}-${i}`, at: Date.parse(date + 'T18:00:00Z') + i, date, season: 3, a, b, sets: [[x, n * 16 - x]], fun: false, n, ev };
});
const season = (days, last = 3) => Array.from({ length: days }, (_, i) => evening(i + 1, i + 1 === days ? last : 3)).flat();
const old = [[6, 4], [3, 6], [5, 5]].map((s, i) => ({ id: 'alt' + i, at: Date.parse('2026-12-27T18:00:00Z') + i, date: '2026-12-27', season: 2,
  a: ['Elia', 'Lennart'], b: ['JB', 'Steven'], sets: [s], fun: false, n: 3 }));
const cfg = { season: 2, length: 27, days: 9, fmt: 2, start: 1 }, cfg3 = { ...cfg, season: 3, ame: [3] };
const words = async (page, sel = 'body') => {
  const text = await page.locator(sel).first().innerText();
  assert.doesNotMatch(text, /NaN|undefined|Infinity|\[object|null/, sel);
  return text;
};

async function starting(browser) {
  const { page, state, save, at, text } = await open(browser, 375, true, { cfg, matches: old }, '2027-01-04');
  await at('#openCfg').click();
  assert.match(await text('#kinds [aria-pressed=true]'), /Americano/);
  await fits(page);
  await at('#newS').click();
  assert.equal(state.data.cfg.season, 2);
  await save('#newS');
  assert.deepEqual(state.data.cfg, cfg3);
  assert.equal(await page.locator('#mdTabs [role=tab]').count(), 1);
  for (const [k, points] of [22, 25, 27].entries()) {
    await page.clock.setFixedTime(new Date(`2027-01-04T20:${20 + k}:00+01:00`)); // Die ID entsteht aus der Uhrzeit.
    if (k < 2) await at('#plan [data-pair]').click(); else await at('#fab').click();
    if (k === 1) { // Das andere Team wird beim Tippen ergänzt.
      await at('#sheetAdd [data-side="1"][data-pt]').fill('23');
      assert.equal(await at('#sheetAdd [data-side="0"][data-pt]').inputValue(), '25');
    } else await at('#sheetAdd [data-side="0"][data-pt]').fill(String(k ? points : 49));
    if (!k) {
      assert.equal(await at('#save').isDisabled(), true);
      // Zeit um nach 40 Punkten: 18:22 wird zu 22:26.
      await at('#timeUp').check();
      await at('#sheetAdd [data-side="0"][data-pt]').fill('18');
      await at('#sheetAdd [data-side="1"][data-pt]').fill('22');
      assert.match(await text('#live'), /aus 18:22 wird 22:26/);
    }
    await fits(page);
    await save('#save');
    await page.evaluate(() => { document.querySelector('#layer').replaceChildren(); });
  }
  assert.deepEqual(state.data.matches.slice(3).map(m => [m.ev, m.n, m.season]), [[1, 3, 3], [1, 3, 3], [1, 3, 3]]);
  const points = Object.fromEntries(['Lennart', 'Steven', 'Elia', 'JB'].map(name => [name, state.data.matches.slice(3).reduce((sum, m) => sum + m.sets[0][m.a.includes(name) ? 0 : 1], 0)]));
  assert.deepEqual(points, { Lennart: 72, Steven: 76, Elia: 74, JB: 66 });
  assert.match((await text('#ladder')).replace(/\s+/g, ' '), /Steven.*82.*Elia.*74.*Lennart.*72.*JB.*66/i);
  assert.match(await text('#title'), /Steven führt nach Matchday 1/i);
  await page.close();
  assert.deepEqual(state.errors, []);
}

async function finishing(browser) {
  const { page, state, save, at, text } = await open(browser, 390, true, { cfg: cfg3, matches: [...old, ...season(6, 2)] }, '2027-01-24');
  await at('#plan [data-pair]').click();
  await at('#sheetAdd [data-side="0"][data-pt]').fill('31');
  await save('#save');
  await page.evaluate(() => { document.querySelector('#layer').replaceChildren(); });
  assert.match(await text('#title'), /gewinnt Saison 3/i);
  assert.match(await text('#champ'), /FINALE/i);
  await at('#mdTabs [data-md="A7"]').click();
  await page.clock.setFixedTime(new Date('2027-01-24T21:00:00+01:00'));
  await at('#plan [data-pair]').click();
  const chip = (set, side, v) => at(`#sheetAdd [data-s="${set}"][data-side="${side}"][data-v="${v}"]`).click();
  await chip(0, 0, 6); await chip(0, 1, 4);
  await chip(1, 0, 4); await chip(1, 1, 6);
  assert.equal(await at('#save').isDisabled(), true);
  await at('#sheetAdd [data-s="2"][data-side="0"][data-pt]').fill('8');
  await at('#sheetAdd [data-s="2"][data-side="1"][data-pt]').fill('10');
  await fits(page);
  const table = await text('#ladder');
  await save('#save');
  await page.evaluate(() => { document.querySelector('#layer').replaceChildren(); });
  const fin = state.data.matches.at(-1);
  assert.deepEqual([fin.ev, fin.sets, fin.season], [7, [[6, 4], [4, 6], [8, 10]], 3]);
  assert.match(await text('#champ'), new RegExp('FINALSIEGER\\s+[\\s\\S]*' + fin.b[0], 'i'));
  assert.equal(await text('#ladder'), table);
  await page.close();
  assert.deepEqual(state.errors, []);
}

// Alle Ansichten in jeder Phase der Saison: kein Überlauf, keine Rechenreste, und in der Saison ist nur beim Finale von Games die Rede.
async function watching(browser, width, matches, cfgX = cfg3, now = '2027-01-30') {
  const { page, state, at } = await open(browser, width, false, { cfg: cfgX, matches: [...old, ...matches] }, now);
  for (const view of ['all', '3']) {
    if (await page.locator('#seasonSel').count()) await page.locator('#seasonSel').selectOption(view);
    else await at(`#kicker [data-v="${view}"]`).click();
    for (const tab of ['spieler', 'teams', 'duell', 'matches', 'saisons', 'start']) {
      await at(`#tabs [data-t="${tab}"]`).click();
      await fits(page);
      await words(page);
    }
    // Rückwärts, damit danach wieder die Tabelle zu sehen ist. In der Formkurve wählt ein Tipp in die Mitte eine Runde.
    for (const mode of (await page.locator('#rankSw button').all()).reverse()) if (await mode.isVisible()) { await mode.click(); await fits(page); await words(page, '#ladder'); }
    for (const name of [0, 1, 2, 3]) {
      await page.locator('#ladder [data-player]').nth(name).click();
      await fits(page);
      const text = await words(page, '#sheetD');
      if (view === '3') assert.doesNotMatch(text.replace(/Saisonvergleich[\s\S]*/i, ''), /Games|×2|x2/);
      await at('#dClose').click();
      await page.locator('#sheetD').waitFor({ state: 'detached' });
    }
  }
  if (await page.locator('#recapBtn').count()) {
    await at('#recapBtn').click();
    await fits(page);
    assert.doesNotMatch(await words(page, '#layer'), /Games|Match(es)?\b/);
    await page.evaluate(() => { document.querySelector('#layer').replaceChildren(); });
  }
  for (const tab of await page.locator('#mdTabs [role=tab]').all()) { await tab.click(); await fits(page); await words(page, '#matchday'); }
  await page.close();
  assert.deepEqual(state.errors, []);
}

module.exports = async browser => {
  await starting(browser);
  await finishing(browser);
  const fin = { id: 'fin', at: Date.parse('2027-01-28T18:00:00Z'), date: '2027-01-28', season: 3, a: A[0], b: A[1], sets: [[6, 4], [3, 6], [10, 7]], fun: false, n: 3, ev: 7 };
  const next = evening(1).map(m => ({ ...m, id: 'x' + m.id, season: 4, date: '2027-02-02', at: m.at + 29 * 864e5 }));
  await Promise.all([[], season(1, 1), season(4, 2), season(6)].map(matches => watching(browser, 375, matches)));
  await Promise.all([watching(browser, 360, [...season(6), fin]), watching(browser, 1280, [...season(6), fin]),
    watching(browser, 390, [...season(6), fin, ...next], { ...cfg3, season: 4, ame: [3, 4] }, '2027-02-02')]);
  console.log('Americano geprüft');
};
