// Saison mit rotierenden Teams im Browser: starten, Matches und Finale eintragen, alle Ansichten ansehen. Alle HTTP-Ziele werden lokal simuliert.
const assert = require('node:assert/strict');
const { open, fits } = require('./duo-browser.cjs');
const A = [['Elia', 'JB'], ['Lennart', 'Steven']], B = [['Elia', 'Lennart'], ['JB', 'Steven']], C = [['Elia', 'Steven'], ['JB', 'Lennart']];
const ORDER = [[A, B, C], [B, C, A], [C, A, B], [C, B, A], [A, C, B], [B, A, C]];
const SCORES = [[3, 6, 5], [4, 6, 3], [5, 5, 5], [6, 4, 3], [3, 6, 6], [6, 3, 6]];
const evening = (ev, count = 3) => ORDER[ev - 1].slice(0, count).map(([a, b], i) => {
  const date = `2027-01-${String(4 * ev).padStart(2, '0')}`, x = SCORES[ev - 1][i];
  return { id: `e${ev}-${i}`, at: Date.parse(date + 'T18:00:00Z') + i, date, season: 3, a, b, sets: [[x, x === 6 ? 4 : x === 5 ? 5 : 6]], fun: false, n: 3, ev,
    ...(ev === 1 ? { pts: [21 + i, 27 - i] } : {}) };
});
const season = (days, last = 3) => Array.from({ length: days }, (_, i) => evening(i + 1, i + 1 === days ? last : 3)).flat();
const old = [[6, 4], [3, 6], [5, 5]].map((s, i) => ({ id: 'alt' + i, at: Date.parse('2026-12-27T18:00:00Z') + i, date: '2026-12-27', season: 2,
  a: ['Elia', 'Lennart'], b: ['JB', 'Steven'], sets: [s], fun: false, n: 3 }));
const cfg = { season: 2, length: 27, days: 9, fmt: 2, start: 1 }, cfg3 = { ...cfg, season: 3, ame: [3] };
const words = async (page, sel = 'body') => {
  const text = await page.locator(sel).first().innerText();
  assert.doesNotMatch(text, /NaN|undefined|Infinity|\[object|null|\bRunden?\b|Tagessieg|Americano/, sel);
  return text;
};

const chip = (at, set, side, v) => at(`#sheetAdd [data-s="${set}"][data-side="${side}"][data-v="${v}"]`).click();

async function starting(browser) {
  const { page, state, save, at, text } = await open(browser, 375, true, { cfg, matches: old }, '2027-01-04');
  await at('#openCfg').click();
  assert.match(await text('#kinds [aria-pressed=true]'), /Jeder mit jedem/);
  await fits(page);
  await at('#newS').click();
  assert.equal(state.data.cfg.season, 2);
  await save('#newS');
  assert.deepEqual(state.data.cfg, cfg3);
  assert.equal(await page.locator('#mdTabs [role=tab]').count(), 1);
  for (const [k, [x, y]] of [[3, 6], [6, 2], [5, 5]].entries()) {
    await page.clock.setFixedTime(new Date(`2027-01-04T20:${20 + k}:00+01:00`)); // Die ID entsteht aus der Uhrzeit.
    if (k < 2) await at('#plan [data-pair]').click(); else await at('#fab').click();
    assert.match(await text('#entryMeta'), new RegExp('Matchday 1 · Match ' + (k + 1)));
    assert.equal(await page.locator('#addSet, #sheetAdd [data-pt]').count(), 0);
    if (!k) { // 6:6 bleibt gesperrt.
      await chip(at, 0, 0, 6); await chip(at, 0, 1, 6);
      assert.equal(await at('#save').isDisabled(), true);
    }
    await chip(at, 0, 0, x); await chip(at, 0, 1, y);
    await fits(page);
    await save('#save');
    await at('.toast .ud').waitFor();
    assert.equal(await page.locator('.toast .nx').count(), k < 2 ? 1 : 0, 'Nächstes Match nach Match ' + (k + 1));
    await page.evaluate(() => { document.querySelector('#layer').replaceChildren(); });
  }
  assert.deepEqual(state.data.matches.slice(3).map(m => [m.ev, m.n, m.season, m.sets]), [[1, 3, 3, [[3, 6]]], [1, 3, 3, [[6, 2]]], [1, 3, 3, [[5, 5]]]]);
  assert.match((await text('#ladder')).replace(/\s+/g, ' '), /Lennart.*\+7.*Elia.*\+1.*Steven.*−1.*JB.*−7/i);
  assert.match(await text('#title'), /Lennart führt nach Matchday 1/i);
  // Der Simulator zeigt an jedem Matchday drei verschiedene Paarungen.
  await at('#mdTabs [data-md="A2"]').click();
  await at('#simBtn').click();
  assert.deepEqual(await page.locator('#sheetSim .sim-open .duo').allInnerTexts().then(l => l.map(x => x.replace(/\s+/g, ' ').trim().split(' ').slice(-3).join(' '))), ['Elia und Lennart', 'JB und Steven']);
  await at('#sheetSim [data-side="0"][data-v="6"]').click(); await at('#sheetSim [data-side="1"][data-v="0"]').click();
  assert.match(await text('#sheetSim .sim-open'), /Elia und Steven[\s\S]*JB und Lennart/);
  assert.match(await text('#sheetSim .sim-rows'), /Lennart[\s\S]*\+13/);
  await fits(page); await words(page, '#sheetSim');
  await page.close();
  assert.deepEqual(state.errors, []);
}

async function finishing(browser) {
  const { page, state, save, at, text } = await open(browser, 390, true, { cfg: cfg3, matches: [...old, ...season(6, 2)] }, '2027-01-24');
  await at('#plan [data-pair]').click();
  await chip(at, 0, 0, 6); await chip(at, 0, 1, 1);
  await save('#save');
  await page.evaluate(() => { document.querySelector('#layer').replaceChildren(); });
  assert.match(await text('#title'), /gewinnt Saison 3/i);
  assert.match(await text('#champ'), /FINALE/i);
  await at('#mdTabs [data-md="A7"]').click();
  await page.clock.setFixedTime(new Date('2027-01-24T21:00:00+01:00'));
  await at('#plan [data-pair]').click();
  await chip(at, 0, 0, 6); await chip(at, 0, 1, 4);
  await chip(at, 1, 0, 4); await chip(at, 1, 1, 6);
  assert.equal(await at('#save').isDisabled(), true);
  await at('#sheetAdd [data-s="2"][data-side="0"][data-pt]').fill('8');
  await at('#sheetAdd [data-s="2"][data-side="1"][data-pt]').fill('10');
  await fits(page);
  const table = await text('#ladder');
  await save('#save');
  await at('.toast .ud').waitFor();
  assert.equal(await page.locator('.toast .nx').count(), 0, 'Nach dem Finale gibt es kein nächstes Match');
  await page.evaluate(() => { document.querySelector('#layer').replaceChildren(); });
  const fin = state.data.matches.at(-1);
  assert.deepEqual([fin.ev, fin.sets, fin.season], [7, [[6, 4], [4, 6], [8, 10]], 3]);
  assert.match(await text('#champ'), new RegExp('FINALSIEGER\\s+[\\s\\S]*' + fin.b[0], 'i'));
  assert.equal(await text('#ladder'), table);
  assert.equal(await at('#shareDay').innerText().then(x => x.trim()), 'Finale teilen');
  await page.close();
  assert.deepEqual(state.errors, []);
}

// Alle Ansichten in jeder Phase der Saison: kein Überlauf, keine Rechenreste und keine Reste der Punktewertung.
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
    // Rückwärts, damit danach wieder die Tabelle zu sehen ist. In der Formkurve wählt ein Tipp in die Mitte ein Match.
    for (const mode of (await page.locator('#rankSw button').all()).reverse()) if (await mode.isVisible()) { await mode.click(); await fits(page); await words(page, '#ladder'); }
    for (const name of [0, 1, 2, 3]) {
      await page.locator('#ladder [data-player]').nth(name).click();
      await fits(page);
      const text = await words(page, '#sheetD');
      if (view === '3') assert.doesNotMatch(text.replace(/Saisonvergleich[\s\S]*/i, ''), /mit ×2|x2/);
      await at('#dClose').click();
      await page.locator('#sheetD').waitFor({ state: 'detached' });
    }
  }
  if (await page.locator('#recapBtn').count()) {
    await at('#recapBtn').click();
    await fits(page);
    await words(page, '#layer');
    await page.evaluate(() => { document.querySelector('#layer').replaceChildren(); });
  }
  for (const tab of await page.locator('#mdTabs [role=tab]').all()) { await tab.click(); await fits(page); await words(page, '#matchday'); }
  await page.close();
  assert.deepEqual(state.errors, []);
}

// Kleine Angaben, die nur zu bestimmten Zeitpunkten stimmen.
async function details(browser, fin) {
  for (const [now, label] of [['2027-01-16', 'Matchday 4 von 6 läuft'], ['2027-01-18', '3 von 6 Matchdays']]) {
    const { page, state, text } = await open(browser, 375, false, { cfg: cfg3, matches: [...old, ...season(4, 2)] }, now);
    assert.match(await text('#seasonProgress'), new RegExp('^' + label));
    await page.close();
    assert.deepEqual(state.errors, []);
  }
  const { page, state, at } = await open(browser, 375, false, { cfg: cfg3, matches: [...old, ...season(6), fin] }, '2027-01-30');
  await at('#mdTabs [data-md="A7"]').click();
  assert.equal(await at('#shareDay').innerText().then(x => x.trim()), 'Finale teilen');
  // Das Finale ändert die Tabelle der Saison nicht, in Gesamt zählt es mit.
  await at('#tabs [data-t="matches"]').click();
  assert.equal(await page.locator('.mrow').first().locator('.pm').count(), 0);
  assert.ok(await page.locator('.mrow').nth(1).locator('.pm').count());
  await at('#kicker [data-v="all"]').click();
  assert.ok(await page.locator('.mrow').first().locator('.pm').count());
  // Rekorde stehen neben den Saisons und bleiben beim Wechsel der Ansicht offen.
  await at('#tabs [data-t="saisons"]').click();
  await at('[data-arch="1"]').click();
  assert.equal(await page.locator('.rec').count(), 2);
  await fits(page);
  await words(page, '#panel');
  await at('#kicker [data-v="2"]').click();
  assert.equal(await page.locator('.rec').count(), 2);
  await at('[data-arch="0"]').click();
  assert.ok(await page.locator('.scard').count());
  await at('#kicker [data-v="all"]').click();
  // Balken im Team-Fenster: ein Plus beginnt in der Mitte, ein Minus endet dort.
  await at('#tabs [data-t="teams"]').click();
  await page.locator('.team-table [data-team]').nth(1).click();
  await page.waitForTimeout(1000);
  const bars = await page.locator('#sheetD .hbar.dv i').evaluateAll(all => all.map(i => {
    const bar = i.parentElement.getBoundingClientRect(), box = i.getBoundingClientRect(), mid = bar.left + bar.width / 2;
    return { neg: i.classList.contains('neg'), off: Math.abs((i.classList.contains('neg') ? box.right : box.left) - mid) };
  }));
  assert.ok(bars.some(b => b.neg) && bars.some(b => !b.neg));
  for (const b of bars) assert.ok(b.off < 2, JSON.stringify(b));
  await page.close();
  assert.deepEqual(state.errors, []);
}

module.exports = async browser => {
  await starting(browser);
  await finishing(browser);
  const fin = { id: 'fin', at: Date.parse('2027-01-28T18:00:00Z'), date: '2027-01-28', season: 3, a: A[0], b: A[1], sets: [[6, 4], [3, 6], [10, 7]], fun: false, n: 3, ev: 7 };
  await details(browser, fin);
  const next = evening(1).map(m => ({ ...m, id: 'x' + m.id, season: 4, date: '2027-02-02', at: m.at + 29 * 864e5 }));
  await Promise.all([[], season(1, 1), season(4, 2), season(6)].map(matches => watching(browser, 375, matches)));
  await Promise.all([watching(browser, 360, [...season(6), fin]), watching(browser, 1280, [...season(6), fin]),
    watching(browser, 390, [...season(6), fin, ...next], { ...cfg3, season: 4, ame: [3, 4] }, '2027-02-02')]);
  console.log('Rotierende Teams geprüft');
};
