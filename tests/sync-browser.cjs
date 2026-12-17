// Vom Browsertest aufgerufen. Alle Ergebnisse und GitHub-Antworten sind simuliert.
const assert = require('node:assert/strict');

module.exports = async function checkSync(page, owner, width, current, version) {
  const button = page.getByRole('button', { name: 'Ergebnisse aktualisieren' });
  const stamp = page.locator('#syncTime'), issue = page.locator('#syncIssue');
  const stampValue = () => stamp.getAttribute('datetime');
  const fit = async () => {
    assert.ok(await page.evaluate(() => {
      const row = document.querySelector('.sync'), b = row.querySelector('button').getBoundingClientRect();
      return document.documentElement.scrollWidth <= innerWidth + 1 && b.height >= 44 &&
        [...row.children].every(el => el.getBoundingClientRect().right <= innerWidth && el.scrollWidth <= el.clientWidth + 1);
    }), 'Status und Tippfläche bei ' + width);
  };
  await fit();
  if ((width === 360 && !owner) || (width === 1280 && owner)) {
    const capture = async key => {
      const shot = await page.locator('header').screenshot({ animations: 'disabled', type: 'jpeg', quality: 72 });
      for (const part of shot.toString('base64').match(/.{1,3500}/g)) console.log('HEADER' + width + key + ' ' + part);
    };
    const hidden = await page.addStyleTag({ content: '.sync { display:none }' });
    await capture('before');
    await hidden.evaluate(el => el.remove());
    await capture('after');
  }
  const first = await stampValue();
  assert.ok(Date.parse(first));
  const data = { ...current, matches: [{ ...current.matches[0], id: 'vorjahr', season: 1 }, ...current.matches] };
  const path = owner ? '**/contents/docs/data.json?*' : '**/data.json?*';
  let offline = true, delay;
  const mock = async route => {
    assert.equal(route.request().method(), 'GET');
    if (delay) await delay;
    if (offline) return route.fulfill({ status: 503, body: '' });
    return route.fulfill({ json: owner ? { sha: version, content: Buffer.from(JSON.stringify(data)).toString('base64') } : data });
  };
  await page.route(path, mock);
  await button.click();
  await issue.getByText('Abruf fehlgeschlagen').waitFor();
  assert.equal(await stampValue(), first);
  await fit();
  if (owner) {
    // Antwort erst dann freigeben, wenn ein konkreter Spielstand im Formular steht.
    let finish;
    delay = new Promise(resolve => { finish = resolve; });
    offline = false;
    await button.click();
    assert.ok(await button.isDisabled());
    await page.locator(width < 860 ? '#openAdd2' : '#openAdd').click();
    const chip = page.locator('.chips [data-side="0"][data-v="5"]').first();
    await chip.click();
    finish();
    await page.waitForFunction(() => !document.querySelector('#refreshResults').disabled);
    assert.equal(await chip.getAttribute('aria-pressed'), 'true');
    assert.equal(await stampValue(), first);
    await page.locator('#cancel').click();
  } else {
    offline = false;
    await button.press('Enter');
  }
  await page.locator('#kicker [data-v="1"]').waitFor();
  await page.waitForFunction(() => !document.querySelector('#syncIssue').textContent);
  assert.notEqual(await stampValue(), first);
  await fit();
  for (const choice of ['1','all','2']) {
    const season = page.locator('#kicker [data-v="' + choice + '"]');
    await season.click();
    assert.equal(await season.getAttribute('aria-pressed'), 'true');
  }
  await page.locator('#ladder .lrow').first().press('Enter');
  await page.locator('#dClose').click();
  for (const item of await page.locator('#tabs button').all()) {
    await item.click();
    assert.equal(await item.getAttribute('aria-selected'), 'true');
  }
  await page.unroute(path, mock);
  await page.reload();
  await page.locator('#ghFoot').waitFor();
};
