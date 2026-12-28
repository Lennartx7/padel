// Playwright mit installiertem Chrome. Alle HTTP-Ziele werden lokal simuliert.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = file => readFileSync(join(__dirname, '../docs', file));
const url = 'https://padel.test/';
const version = 'b'.repeat(40);
const cfg = { season: 2, length: 27, days: 9, fmt: 2 };
const game = i => ({ id: 'm' + i, at: 1797366511454 + i, date: '2026-12-15', season: 2,
  a: ['Lennart','JB'], b: ['Elia','Steven'], sets: [[6, 4]], fun: false, n: 3 });
const current = { cfg, matches: [game(1), game(3)] };
const backup = { cfg, matches: [game(1), game(2)] };

async function checkEntries(page, count, writes) {
  const at = sel => page.locator(sel).first();
  await page.setViewportSize({ width: 375, height: 667 });
  await at('#dayLinks [data-jump=next]').tap();
  await at('#plan [data-d="' + count + '"]').tap();
  for (let i = 0; i < count; i++) {
    const label = 'Match ' + (3 + i), w = count === 3 && i === 0 ? 1 : 2;
    assert.equal(await page.locator('.pslot').count(), count - i);
    assert.equal(await page.locator('button.pslot').count(), 1);
    assert.equal(await at('.pslot.next b').innerText(), label);
    if (!i) {
      await at('.pslot:nth-child(2)').tap();
      assert.equal(await page.locator('#sheetAdd').count(), 0);
    }
    await at(i ? '.toast .nx' : '.pslot.next').tap();
    assert.equal(await at('#entryMeta strong').innerText(), 'Saison 2 · ' + label);
    assert.equal(await at('#entryMeta .tag').innerText(), w === 1 ? 'zählt einfach' : 'zählt doppelt');
    const teams = await page.locator('.trow span').allTextContents();
    await at('.chips [data-side="0"][data-v="4"]').tap();
    await at('.chips [data-side="1"][data-v="6"]').tap();
    assert.ok(await page.locator('.chips button, #save').evaluateAll(items => items.length === 17 && items.every(el => {
      const r = el.getBoundingClientRect();
      return r.height >= 44 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })), 'Beide Zahlenreihen und Speichern gleichzeitig bedienbar');
    assert.deepEqual(await page.locator('#live .result-line').allTextContents(), [teams[0] + '4', teams[1] + '6']);
    await at('#save').tap();
    await at('.toast .ud').waitFor();
    assert.equal(await at('.toast span').innerText(), label + ' (×' + w + ') gespeichert.\n' + teams.join(' 4:6 '));
    assert.equal(writes.length, i + 1);
    const saved = JSON.parse(Buffer.from(writes.at(-1).content, 'base64')).matches;
    assert.deepEqual(saved.slice(0, 2), current.matches);
    assert.deepEqual(saved.at(-1).sets, [[4, 6]]);
    assert.equal(saved.at(-1).n, count);
    await at('#tab-matches').tap();
    assert.equal(await at('.history-score small').innerText(), label);
    assert.equal(await at('.history-score .tag').innerText(), '×' + w);
    assert.equal(await at('.history-score .msets').innerText(), '4:6');
  }
  // Nach dem letzten Match darf die Vorschau den Spieltag weder verlängern noch umwerten.
  await at('#tab-start').tap();
  const today = '#mdTabs [data-md="2026-12-17"]';
  const factors = () => page.locator('#plan .day-score .tag').allTextContents();
  const finished = count === 2 ? ['×2', '×2'] : ['×1', '×2', '×2'];
  assert.equal(await at(today).getAttribute('aria-selected'), 'true');
  assert.deepEqual(await factors(), finished);
  await at(today).press('ArrowRight');
  for (const size of [2, 3]) {
    await at('#plan [data-d="' + size + '"]').press('Enter');
    assert.equal(await page.locator('.pslot').count(), size);
    assert.equal(await page.locator('button.pslot').count(), 0);
    assert.equal(await at('.pslot b').innerText(), 'Match ' + (3 + count));
    assert.equal(await at('.pslot small').innerText(), size === 2 ? 'zählt doppelt' : 'zählt einfach');
  }
  await at('#mdTabs [data-md=next]').press('ArrowLeft');
  assert.deepEqual(await factors(), finished);
  assert.equal(writes.length, count);
  await at('#tab-matches').tap();
  await at('.mrow .go').tap();
  assert.equal(await at('#sh').innerText(), 'Ergebnis ändern');
  await at('.chips [data-side="0"][data-v="6"]').tap();
  assert.ok(await at('#save').isDisabled());
}

async function checkPodium(page) {
  // Beide haben +6, aber Lennart gewinnt drei Matches und Steven zwei.
  const first = { ...game(1), season: 1, a: ['Lennart','Steven'], b: ['Elia','JB'], sets: [[6,0]] };
  const rest = [[6,4],[6,4],[2,6]].map((score,i) => ({ ...game(i+2), season: 1, sets: [score] }));
  for (const [matches, names, ranks] of [
    [[first,...rest], 'Lennart', ['2','1','3']],
    [[first], 'Lennart und Steven', ['1','1','3','3']],
    [[first,{ ...first, id: 'm2', at: first.at+1, sets: [[0,6]] }], 'Lennart, Steven, Elia und JB', ['1','1','1','1']]
  ]) {
    await page.route('**/data.json?*', r => r.fulfill({ json: { cfg, matches } }), { times: 1 });
    await page.goto(url);
    await page.locator('#kicker [data-v="1"]').click();
    assert.ok((await page.locator('#title').textContent()).startsWith(names + ' '));
    assert.deepEqual(await page.locator('.pod .blk').allTextContents(), ranks);
    assert.ok(await page.locator('.podium').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.locator('#tab-saisons').click();
    assert.equal(await page.locator('.sc-champ b').textContent(), names);
    assert.equal(await page.locator('.sc-champ small').textContent(), names === 'Lennart' ? 'Sieger' : 'Geteilter Sieg');
  }
}

async function check(browser, width, owner, count = 0) {
  const page = await browser.newPage({ viewport: { width, height: 780 }, hasTouch: width < 800, reducedMotion: 'reduce', serviceWorkers: 'block' });
  page.setDefaultTimeout(8000);
  const errors = [], writes = [];
  let latest = 'a'.repeat(40), saved = current;
  page.on('pageerror', e => errors.push(e.message));
  if (owner) await page.addInitScript(() => localStorage.setItem('padel-gh-token', 'test'));
  await page.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin + '/' === url) {
      const file = u.pathname.slice(1) || 'index.html';
      if (['index.html','gh-loader.js','restore.js'].includes(file))
        return route.fulfill({ contentType: file.endsWith('.html') ? 'text/html' : 'text/javascript', body: read(file) });
      if (file === 'data.json') return route.fulfill({ json: current });
    }
    if (u.hostname !== 'api.github.com' || !owner) return route.abort();
    if (u.pathname === '/user') return route.fulfill({ json: { id: 350206001 } });
    if (u.pathname.endsWith('/padel')) return route.fulfill({ json: { owner: { id: 350206001 }, permissions: { push: true } } });
    if (u.pathname.endsWith('/commits')) return route.fulfill({ json: [
      { sha: version, commit: { committer: { date: '2026-12-15T20:28:49Z' } } }
    ] });
    if (u.pathname.endsWith('/contents/docs/data.json')) {
      if (req.method() === 'PUT') {
        const payload = req.postDataJSON();
        writes.push(payload);
        if (payload.sha !== latest) return route.fulfill({ status: 409, json: {} });
        saved = JSON.parse(Buffer.from(payload.content, 'base64'));
        latest = 'c'.repeat(40);
        return route.fulfill({ json: { content: { sha: latest } } });
      }
      const historical = u.searchParams.get('ref') === version;
      return route.fulfill({ json: { sha: historical ? version : latest,
        content: Buffer.from(JSON.stringify(historical ? backup : saved)).toString('base64') } });
    }
    return route.abort();
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const layout = async () => {
    assert.equal(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.sheet')]
      .every(el => el.scrollWidth <= el.clientWidth + 1)), true, 'Horizontaler Überlauf bei ' + width);
  };
  try {
    if (count) await page.clock.install({ time: new Date('2026-12-17T12:00:00+01:00') });
    await page.goto(url);
    await page.locator('#ghFoot').waitFor();
    if (count) return await checkEntries(page, count, writes);
    await require('./sync-browser.cjs')(page, owner, width, current, version);
    // Prüfen, ob die feste Eingabe oder die Navigation auf dem Handy etwas verdeckt.
    const mobile = width < 860;
    if (mobile) await page.setViewportSize({ width, height: { 360: 740, 375: 667, 390: 844, 430: 932 }[width] });
    const checkHome = async () => {
      if (!mobile) return;
      assert.ok(await page.evaluate(() => {
        const end = document.querySelector('#openAdd2').getBoundingClientRect().top || innerHeight;
        const items = document.querySelectorAll('#syncTime, #refreshResults, #ladder .lrow, #dayLinks button');
        return [...items].every(el => {
          const r = el.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= end && el.contains(document.elementFromPoint(r.left+r.width/2, r.top+r.height/2));
        });
      }), 'Datenstand, vier Spieler und Spieltage sichtbar bei ' + width);
      assert.equal(await page.locator('#seasonProgress .track i').count(), cfg.days);
      assert.match(await page.locator('#seasonProgress').innerText(), /2 Matches/);
    };
    await checkHome();
    const tab = name => page.getByRole('tab', { name, exact: true });
    assert.equal(await tab('Start').getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#ladder .lrow').count(), 4);
    assert.ok(await page.evaluate(() => {
      const tabs = [...document.querySelectorAll('#tabs button')];
      const limit = document.querySelector('#openAdd2').getBoundingClientRect().top || innerHeight;
      return tabs.length === 6 && tabs.every(b => {
        const r = b.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.height >= 44 && r.bottom <= limit;
      }) && (innerWidth >= 860 || document.querySelector('#dayLinks').getBoundingClientRect().bottom <= limit);
    }), 'Navigation und Spieltag im ersten Bildschirm');
    assert.ok(await page.locator('#rankSw button, #kicker button, #dayLinks button').evaluateAll(items =>
      items.every(el => el.getBoundingClientRect().height >= 44)));
    // Playwright scrollt sonst, wenn es während einer Bewegung klickt.
    const settled = () => page.waitForFunction(() => !document.getAnimations().some(a => a.playState === 'running'));
    // Echte Werte ab dem ersten Bild, auch beim Wechsel der Bewegungseinstellung.
    const scoresReady = () => page.evaluate(() => {
      const values = [...document.querySelectorAll('#ladder [data-cv]')];
      return values.length === 4 && values.every(el => Number(el.textContent.replace('−', '-')) === Number(el.dataset.cv));
    });
    assert.ok(await scoresReady());
    const raw = page.locator('#rawRank');
    await raw.click();
    assert.equal(await raw.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.locator('#ladder .rank').allTextContents(), ['1','1','3','3']);
    assert.deepEqual(await page.locator('#ladder .lstat b').allTextContents(), ['+4','+4','−4','−4']);
    assert.deepEqual(await page.locator('#ladder .lrow').first().locator('.quick-games').allTextContents(), ['12 : 8','+8']);
    assert.equal(await page.locator('#ladder .mv').count(), 0);
    await checkHome();
    await layout();
    await page.locator('#ladder .lrow').first().press('Enter');
    assert.deepEqual((await page.locator('.pstats b').allTextContents()).slice(0, 2), ['+8','+4']);
    assert.equal(await page.locator('#formRange').count(), 0);
    assert.deepEqual(await page.locator('#formStats td').allTextContents(), ['2 von 2','100 %','12 : 8','+4','60 %']);
    const curve = page.locator('#curveTrack');
    await curve.press('Home');
    assert.equal(await page.locator('#curveValue').innerText(), 'Bilanz +2');
    await page.locator('[data-curve=share]').click();
    assert.equal(await page.locator('#curveValue').innerText(), 'Games-Anteil 60 %');
    await page.locator('#curveNext').click();
    assert.equal(await curve.getAttribute('aria-valuenow'), '2');
    await page.locator('[data-curve=elo]').click();
    assert.equal(await page.locator('#curveValue').innerText(), 'Elo ' + await page.locator('.pstats b').last().innerText());
    await page.locator('#sheetD summary').filter({ hasText: 'Bilanz nach Spieltag' }).click();
    assert.ok(await page.locator('#sheetD .hbar i:visible').first().evaluate(bar => {
      const track = bar.parentElement.getBoundingClientRect();
      return Math.abs(bar.getBoundingClientRect().left - track.left - track.width/2) < 1;
    }), 'Positive Bilanz startet an der Nulllinie');
    await layout();
    await page.keyboard.press('Escape');
    await page.locator('#rankSw [data-r=saison]').click();
    assert.deepEqual(await page.locator('#ladder .lstat b').allTextContents(), ['+8','+8','−8','−8']);
    assert.equal(writes.length, 0);
    if (width === 390 && !owner) {
      assert.ok(await page.evaluate(() => {
        document.querySelector('#tab-teams').click();
        return matchMedia('(prefers-reduced-motion: reduce)').matches &&
          document.querySelector('#panel').getAnimations({ subtree: true }).length > 0;
      }), 'Animationen laufen auch bei reduzierter Bewegung');
      await tab('Start').click();
      await settled();
    }
    await page.locator('#rankSw [data-r=form]').click();
    assert.ok(await scoresReady());
    await settled();
    await checkHome();
    const marker = page.locator('.spark .sk-d').first();
    assert.equal(await marker.evaluate(el => getComputedStyle(el).visibility), 'hidden');
    if (width === 390 || width === 1280) {
      await page.locator('.spark').first().hover();
      assert.equal(await marker.evaluate(el => getComputedStyle(el).visibility), 'visible');
      await page.locator('#standings h2').click();
      assert.equal(await marker.evaluate(el => getComputedStyle(el).visibility), 'hidden');
      assert.ok(await scoresReady());
    }
    await page.locator('#rankSw [data-r=saison]').click();
    if (owner) {
      const add = page.locator(width < 860 ? '#openAdd2' : '#openAdd');
      await add.press('Enter');
      await page.keyboard.press('Shift+Tab');
      assert.ok(await page.locator('#sheetAdd').evaluate(el => el.contains(document.activeElement)));
      const chip = page.locator('.chips [data-side="0"][data-v="5"]').first();
      await chip.press('Enter');
      assert.ok(await chip.evaluate(el => el === document.activeElement && el.getAttribute('aria-pressed') === 'true'));
      await page.keyboard.press('Escape');
      assert.ok(await add.evaluate(el => el === document.activeElement));
      assert.equal(writes.length, 0);
    }
    if (width === 390) {
      // Wischen schließt Fenster, aber keine begonnene Eingabe. Danach ist die Seite sofort bedienbar.
      const cdp = await page.context().newCDPSession(page);
      const swipe = async () => {
        await settled();
        for (let y = 0; y <= 300; y += 50)
          await cdp.send('Input.dispatchTouchEvent', { type: y ? 'touchMove' : 'touchStart', touchPoints: [{ x: 60, y: 420 + y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      await page.locator('#ladder .lrow').first().click();
      await swipe();
      assert.equal(await page.locator('#layer').innerHTML(), '');
      await settled();
      assert.equal(await page.locator('.sheet').count(), 0);
      if (owner) {
        await page.locator('#openAdd2').click();
        await settled();
        await page.locator('.chips [data-side="0"][data-v="5"]').first().click();
        await swipe();
        assert.equal(await page.locator('.chips [aria-pressed=true]').count(), 1);
        await page.locator('#cancel').click();
        await settled();
      }
    }
    await page.locator('#dayLinks [data-jump="2026-12-15"]').click();
    assert.equal(await page.locator('#mdTabs [aria-selected=true]').getAttribute('data-md'), '2026-12-15');
    assert.equal(await page.locator('#plan [data-show]').count(), 2);
    if (mobile) {
      assert.ok(await page.evaluate(() => {
        const top = document.querySelector('#tabs').getBoundingClientRect().bottom;
        const court = document.querySelector('#court').getBoundingClientRect().top;
        const limit = document.querySelector('#openAdd2').getBoundingClientRect().top || innerHeight;
        return [...document.querySelectorAll('#plan .sc')].every(el => {
          const r = el.getBoundingClientRect();
          return r.top >= top && r.bottom <= Math.min(limit, court);
        });
      }), 'Ergebnisse oberhalb des Platzes');
    }
    // In den Testdaten steht das alphabetisch erste Duo an zweiter Stelle.
    const score = await page.locator('#plan [data-show][aria-pressed=true] .sc').innerText();
    assert.equal(score, '4:6');
    assert.equal(await page.locator('#court > svg text.num').textContent(), score);
    if (mobile) assert.ok(await page.locator('#court > svg .pl').evaluateAll(items => {
      const all = items.map(g => ({ name: g.lastElementChild.textContent, x: +g.firstElementChild.getAttribute('cx'), y: +g.firstElementChild.getAttribute('cy') }));
      const me = all.find(p => p.name === 'Lennart'), mate = all.find(p => p !== me && p.y === me.y);
      return all.length === 4 && (me.y > Math.min(...all.map(p => p.y)) ? me.x > mate.x : me.x < mate.x);
    }), 'Lennart steht aus Sicht seines Duos rechts');
    await tab('Start').press('ArrowRight');
    // Die vier Bilanzen bleiben beim Antippen und Blättern unter den Kurven.
    const chart = page.locator('#verlauf'), readout = page.locator('.chart-readout');
    assert.equal(await chart.getAttribute('aria-valuenow'), '2');
    assert.deepEqual(await readout.locator('#chartValues b').allTextContents(), ['+8','−8','−8','+8']);
    await chart.scrollIntoViewIfNeeded();
    const area = await chart.boundingBox();
    const point = { position: { x: 36, y: area.height / 2 } };
    if (mobile) await chart.tap(point);
    else await chart.click(point);
    assert.equal(await chart.getAttribute('aria-valuenow'), '0');
    await page.locator('#chartNext').click();
    assert.equal(await chart.getAttribute('aria-valuenow'), '1');
    assert.deepEqual(await readout.locator('#chartValues b').allTextContents(), ['+4','−4','−4','+4']);
    assert.ok(await readout.evaluate(el => el.getBoundingClientRect().top >=
      document.querySelector('#verlauf').getBoundingClientRect().bottom && el.scrollWidth <= el.clientWidth + 1));
    await chart.press('End');
    assert.equal(await page.locator('#chartNext').getAttribute('aria-disabled'), 'true');
    await page.locator('#chartPrev').click();
    assert.equal(await chart.getAttribute('aria-valuenow'), '1');
    await page.locator('.profile-links button').first().click();
    await page.locator('#dClose').press('Enter');
    assert.ok(await page.locator('.profile-links button').first().evaluate(el => el === document.activeElement));
    await tab('Teams').click();
    assert.ok(await page.locator('.team-table').evaluate(t => t.parentElement.scrollWidth <= t.parentElement.clientWidth + 1));
    await tab('Duell').click();
    assert.ok(await page.locator('.dchips button').evaluateAll(items =>
      items.length === 4 && items.every(el => el.offsetHeight >= 44 && el.scrollWidth <= el.clientWidth + 1)));
    await page.locator('[data-dk="3"]').click();
    assert.ok(await page.locator('.dside strong').evaluateAll(names =>
      names.length === 2 && names.every(el => el.scrollWidth <= el.clientWidth + 1)));
    await tab('Start').click();
    assert.ok(await page.locator('#ladder').isVisible());
    assert.equal(await page.locator('#panel').isVisible(), false);
    await page.getByRole('tab', { name: 'Matches', exact: true }).click();
    await page.locator('.mrow').first().waitFor();
    await layout();
    if (!owner) {
      if (width === 360 || width === 1280) await checkPodium(page);
      assert.equal(await page.locator('[data-edit], [data-pair]').count(), 0);
      assert.equal(await page.locator('#openCfg').isVisible(), false);
      assert.equal(await page.locator('#restore').count(), 0);
      assert.equal(writes.length, 0);
      return;
    }
    // Direkt nach einer gespeicherten Korrektur muss der Export bedienbar bleiben.
    await page.evaluate(sha => {
      sessionStorage.setItem('padel-saved-sha', sha);
      sessionStorage.setItem('padel-flash', JSON.stringify({
        msg: 'Änderung gespeichert.', side: null, undo: { id: 'm1' }
      }));
    }, latest);
    await page.reload();
    await button('Rückgängig').waitFor();
    await button('Verwalten').click();
    assert.equal(await button('Rückgängig').isVisible(), false);
    await layout();
    const download = page.waitForEvent('download');
    await button('Sicherung speichern').click();
    assert.deepEqual(JSON.parse(readFileSync(await (await download).path(), 'utf8')), current);
    if (width === 390) {
      // Der erste Modulabruf scheitert. Ein zweiter Versuch muss ohne Neuladen funktionieren.
      await page.route('**/restore.js?*', route => route.abort(), { times: 1 });
      await button('Wiederherstellen').click();
      await page.getByText('Wiederherstellung nicht geladen. Bitte erneut versuchen.').waitFor();
      assert.equal(writes.length, 0);
    }
    await button('Wiederherstellen').click();
    await page.locator('input[type=file]').waitFor({ state: 'attached' });
    await layout();
    const upload = text => page.locator('input[type=file]').setInputFiles({
      name: 'padel-sicherung.json', mimeType: 'application/json', buffer: Buffer.from(text)
    });
    await upload('{');
    await page.locator('.restore-footer').getByText(/ungültig/).waitFor();
    assert.equal(writes.length, 0);
    await button('Zurück').click();
    if (width === 390) await upload(JSON.stringify(backup));
    else {
      await button('Frühere Speicherstände').click();
      await page.locator('.restore-stack button').first().click();
    }
    const next = page.getByRole('button', { name: /Auswahl prüfen/ });
    await next.waitFor();
    assert.ok(await next.isDisabled());
    await page.locator('.restore-choice').click();
    await layout();
    await next.click();
    await layout();
    await button('Zurück').click();
    assert.ok(await page.locator('.restore-choice input').isChecked());
    await next.click();
    assert.equal(writes.length, 0);
    if (width === 375) latest = 'd'.repeat(40);
    await button('Wiederherstellen').evaluate(b => { b.click(); b.click(); });
    if (width === 375) {
      await page.locator('.restore-footer').getByText(/Datenstand geändert/).waitFor();
      assert.equal(writes.length, 0);
    } else {
      await page.getByText('Auswahl wiederhergestellt.', { exact: true }).waitFor();
      assert.equal(writes.length, 1);
      assert.equal(writes[0].sha, 'a'.repeat(40));
      assert.deepEqual(JSON.parse(Buffer.from(writes[0].content, 'base64')), { cfg, matches: [game(1), game(2), game(3)] });
    }
  } catch (e) {
    console.error('Simulierte Schreibvorgänge', writes.length, 'Hinweis', await page.locator('.restore-footer [role=status]').allTextContents());
    throw e;
  } finally {
    await page.close();
    if (errors.length) throw Error(errors.join('\n'));
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    // Start, Bildschirmwechsel und sichtbaren Platz vor den Eingabeabläufen prüfen.
    await require('./performance-browser.cjs')(browser);
    await require('./simulator-browser.cjs')(browser);
    await require('./duo-browser.cjs')(browser);
    await require('./americano-browser.cjs')(browser);
    for (const count of [2, 3]) {
      console.log('Ergebniseingabe', count * 30 + ' Minuten');
      await check(browser, 375, true, count);
    }
    for (const width of [360, 375, 390, 430, 1280]) {
      for (const owner of [false, true]) {
        console.log('Abgleich und Wiederherstellung', width + 'px', owner ? 'Eigentümer' : 'Gast');
        await check(browser, width, owner);
      }
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
