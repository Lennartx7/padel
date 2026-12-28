// Padel-Saison · © 2026 Lennartx7 · Alle Rechte vorbehalten.
(() => {
  'use strict';
  const preIds = new Set(['m1796404619850', 'm1796407585338', 'm1796408528917']);
  const only = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).every(k => keys.includes(k));
  const dateOK = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  const positive = n => Number.isSafeInteger(n) && n > 0;
  const matchKeys = ['id', 'season', 'date', 'at', 'a', 'b', 'sets', 'fun', 'pre', 'n', 'ev'];
  const cfgKeys = ['season', 'length', 'fmt', 'days', 'start', 'ended', 'duo', 'ame'];
  const same = (a, b, keys) => keys.every(k => JSON.stringify(a[k]) === JSON.stringify(b[k]));
  const invalid = () => { throw new Error('Ungültige Sicherung'); };

  // Americano: drei Runden mit je anderen Teams pro Matchday, höchstens ein Finale. Ohne Angabe ev lässt sich ein Ergebnis dort nicht zuordnen.
  function roundsOK(c, matches) {
    const seen = new Set(), size = new Map();
    return matches.every(m => {
      if (!c.ame?.includes(m.season) || m.fun) return !('ev' in m);
      if (!Number.isInteger(m.ev) || m.ev < 1 || m.ev > 7 || m.pre) return false;
      const day = m.season + '|' + m.ev, pair = m.ev === 7 ? day : day + '|' + [m.a, m.b].map(t => [...t].sort().join()).sort().join('|');
      if (seen.has(pair)) return false;
      seen.add(pair);
      if (m.ev === 7) return true;
      const n = m.n ?? 3;
      if (size.has(day) && size.get(day) !== n) return false;
      size.set(day, n);
      return m.sets.length === 1;
    });
  }
  // Steht es im Finale 1:1 nach Sätzen, entscheiden die Games.
  function decided(m) {
    if (m.sets.length < 2) return true;
    const sum = f => m.sets.reduce((n, [x, y]) => n + f(x - y), 0);
    return !!sum(Math.sign) || m.ev === 7 && !!sum(d => d);
  }

  // Keine stillen Reparaturen beim Import. Dieselben Satzregeln wie bei der Eingabe.
  function parse(text, players, setErr) {
    const doc = JSON.parse(text);
    if (!only(doc, ['cfg', 'matches']) || !only(doc.cfg, cfgKeys) || !Array.isArray(doc.matches)) invalid();
    const c = doc.cfg;
    if (!positive(c.season) || !positive(c.length) || ('fmt' in c && !positive(c.fmt)) ||
        ('days' in c && ![3, 6, 9, 12].includes(c.days)) || ('start' in c && ![0, 1, 2].includes(c.start)) ||
        ('ended' in c && !dateOK(c.ended)) ||
        ('duo' in c && (!only(c.duo, Object.keys(c.duo || {})) || Object.entries(c.duo).some(([s, p]) =>
          !/^[1-9]\d*$/.test(s) || +s > c.season || ![0, 1, 2].includes(p)))) ||
        ('ame' in c && (!Array.isArray(c.ame) || !c.ame.length || new Set(c.ame).size !== c.ame.length ||
          c.ame.some(s => !positive(s) || s > c.season || c.duo && s in c.duo)))) invalid();
    const ids = new Set();
    for (const m of doc.matches) {
      if (!only(m, matchKeys) || typeof m.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(m.id) ||
          ids.has(m.id) || !positive(m.season) || m.season > c.season || !dateOK(m.date) ||
          !positive(m.at) || m.at > 8640000000000000 || ('n' in m && ![2, 3].includes(m.n)) ||
          typeof m.fun !== 'boolean' || ('pre' in m && typeof m.pre !== 'boolean')) invalid();
      ids.add(m.id);
      if (preIds.has(m.id) && (!m.pre || m.fun || m.date !== '2026-12-04' || m.season !== 2)) invalid();
      if (![m.a, m.b].every(t => Array.isArray(t) && t.length === 2) ||
          !players.every(p => m.a.includes(p) || m.b.includes(p))) invalid();
      if (!Array.isArray(m.sets) || !m.sets.length || m.sets.length > 3 ||
          m.sets.some((s, k) => !Array.isArray(s) || s.length !== 2 ||
            !s.every(g => Number.isInteger(g) && g >= 0) || setErr(s, m.ev ? { ev: m.ev, n: m.n ?? 3 } : undefined, k)) || !decided(m)) invalid();
    }
    if (!roundsOK(c, doc.matches)) invalid();
    return doc;
  }

  // Auswahl nach ID. Ein älterer Stand darf keine neueren Partien entfernen.
  function compare(current, saved, players, setErr) {
    const now = parse(current, players, setErr), old = parse(saved, players, setErr);
    const byId = new Map(now.matches.map(m => [m.id, m]));
    const changes = [];
    for (const m of old.matches) {
      const prev = byId.get(m.id);
      if (prev && !!prev.pre !== !!m.pre) invalid();
      if (!prev || !same(prev, m, matchKeys)) changes.push({ prev, next: m });
    }
    changes.sort((a, b) => b.next.at - a.next.at);
    const settings = !same(now.cfg, old.cfg, cfgKeys) && old.cfg.season >= now.cfg.season;
    if (settings) changes.push({ settings: true, prev: now.cfg, next: old.cfg });
    function merge(selected) {
      if (!selected.size || [...selected].some(item => !changes.includes(item))) invalid();
      const cfg = [...selected].find(x => x.settings)?.next ?? now.cfg;
      const matches = new Map(byId);
      for (const item of selected) if (!item.settings) matches.set(item.next.id, item.next);
      const result = [...matches.values()].sort((a, b) => a.at - b.at);
      if (result.some(m => m.season > cfg.season)) throw new Error('season');
      if (!roundsOK(cfg, result)) throw new Error('rounds');
      return { cfg, matches: result };
    }
    return { changes, merge, count: old.matches.length, season: old.cfg.season };
  }

  function description(m) {
    const score = m.sets.map(s => s.join(':')).join(' · ');
    const kind = m.ev === 7 ? ' · Finale' : m.ev ? ' · Runde an Matchday ' + m.ev : m.pre ? ' · Übergang' : m.fun ? ' · Spaßspiel' : '';
    return 'Saison ' + m.season + ' · ' + m.date.split('-').reverse().join('.') + ' · ' +
      m.a.join(' & ') + ' gegen ' + m.b.join(' & ') + ' · ' + score + kind +
      (m.n ? ' · ' + m.n + ' geplant' : '');
  }

  function config(c) {
    return 'Saison ' + c.season + ' · ' + (c.days || 9) + ' Spieltage · Länge ' + c.length +
      ' · Format ab Saison ' + (c.fmt || 2) + ' · Startpaarung ' + ((c.start || 0) + 1) +
      (c.duo ? Object.keys(c.duo).map(s => ' · Feste Teams in Saison ' + s).join('') : '') +
      (c.ame ? c.ame.map(s => ' · Americano in Saison ' + s).join('') : '') +
      (c.ended ? ' · Spieltag beendet am ' + c.ended.split('-').reverse().join('.') : '');
  }

  function open({ layer, api, players, setErr, back, close, commit }) {
    layer.innerHTML = `<div class="sheet-bg"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="restore-title">
      <h2 id="restore-title" tabindex="-1">Wiederherstellen</h2>
      <div class="restore-stack"></div>
      <div class="restore-footer"><p class="note" role="status"></p><div class="actions"></div></div>
    </div></div>`;
    const sheet = layer.querySelector('.sheet'), box = sheet.querySelector('.restore-stack');
    const actions = sheet.querySelector('.actions'), status = sheet.querySelector('[role=status]');
    const title = sheet.querySelector('h2');
    let step = 0, busy = false;
    sheet.parentElement.onclick = e => { if (!busy && e.target === sheet.parentElement) close(); };
    function add(parent, tag, text, cls = '') {
      const el = document.createElement(tag);
      el.className = cls;
      el.textContent = text;
      parent.appendChild(el);
      return el;
    }
    function button(parent, text, handler, primary = false) {
      const b = add(parent, 'button', text, primary ? 'btn pri' : 'btn sec');
      b.onclick = handler;
      return b;
    }
    function screen(heading, goBack) {
      step++;
      box.replaceChildren();
      actions.replaceChildren();
      status.textContent = '';
      title.textContent = heading;
      title.focus({ preventScroll: true });
      sheet.scrollTop = 0;
      button(actions, 'Zurück', goBack);
      return step;
    }
    const active = id => id === step && sheet.isConnected;
    const note = text => add(box, 'p', text, 'note');
    function sources() {
      screen('Wiederherstellen', back);
      note('Wähle eine Sicherung. Du siehst alle Unterschiede, bevor du etwas speicherst. Neuere Matches bleiben erhalten.');
      button(box, 'Frühere Speicherstände', () => list(1), true);
      const file = add(box, 'input', '');
      file.type = 'file';
      file.accept = '.json,application/json';
      file.hidden = true;
      button(box, 'JSON-Datei auswählen', () => file.click());
      file.onchange = () => {
        const f = file.files[0];
        if (!f) return;
        file.value = '';
        if (f.size > 1024 * 1024) { status.textContent = 'Die Datei ist größer als 1 MB.'; return; }
        preview(() => f.text(), f.name, sources);
      };
      note('Die Datei wird auf diesem Gerät geprüft. Nur deine bestätigte Auswahl wird gespeichert.');
    }

    async function list(page) {
      const id = screen('Frühere Speicherstände', sources);
      status.textContent = 'Speicherstände werden geladen …';
      try {
        const versions = await api.versions(page);
        if (!active(id)) return;
        status.textContent = '';
        if (page > 1) button(box, 'Neuere anzeigen', () => list(page - 1));
        note(versions.length ? 'Zeitpunkt der Speicherung' : 'Keine weiteren Speicherstände.');
        for (const item of versions) {
          const label = new Date(item.date).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'medium' });
          button(box, label, () => preview(() => api.snapshotAt(item.sha), label, () => list(page)));
        }
        if (versions.length === 20) button(box, 'Ältere anzeigen', () => list(page + 1));
      } catch {
        if (active(id)) status.textContent = 'Verlauf nicht erreichbar. Bitte Verbindung und Zugriff prüfen.';
      }
    }

    async function preview(read, label, goBack) {
      const id = screen('Sicherung prüfen', goBack);
      status.textContent = 'Sicherung wird geladen …';
      let text, result;
      try { text = await read(); }
      catch { if (active(id)) status.textContent = 'Sicherung konnte nicht geladen werden.'; return; }
      if (!active(id)) return;
      try { result = compare(api.currentSnapshot(), text, players, setErr); }
      catch { status.textContent = 'Die Daten sind ungültig oder nicht kompatibel. Es wurde nichts geändert.'; return; }
      const selected = new Set();
      function choose() {
        screen('Auswahl treffen', goBack);
        note(label + ' · Saison ' + result.season + ' · ' + result.count + ' Matches');
        if (!result.changes.length) { note('Keine wiederherstellbaren Unterschiede. Alle neueren Matches bleiben erhalten.'); return; }
        note('Wähle die Änderungen aus, die du übernehmen möchtest. Es wird nichts gelöscht.');
        const next = button(actions, 'Auswahl prüfen', confirmSelection, true);
        const update = () => { next.disabled = !selected.size; next.textContent = 'Auswahl prüfen (' + selected.size + ')'; };
        for (const change of result.changes) {
          const row = add(box, 'label', '', 'restore-choice');
          const input = add(row, 'input', '');
          input.type = 'checkbox';
          input.checked = selected.has(change);
          const info = add(row, 'span', '');
          add(info, 'strong', change.settings ? 'Saisoneinstellungen' : change.prev ? 'Match ändern' : 'Match hinzufügen');
          const describe = change.settings ? config : description;
          if (change.prev) add(info, 'small', 'Aktuell · ' + describe(change.prev));
          add(info, 'small', 'Sicherung · ' + describe(change.next));
          input.onchange = () => { if (input.checked) selected.add(change); else selected.delete(change); update(); };
        }
        update();
      }
      function confirmSelection() {
        let state;
        try { state = result.merge(selected); }
        catch (e) {
          status.textContent = e.message === 'rounds' ?
            'Die Auswahl passt nicht zum aktuellen Stand. An einem Americano-Matchday gibt es jede Paarung nur einmal, und die Saisoneinstellungen gehören dazu.' :
            'Für eine spätere Saison bitte auch die Saisoneinstellungen auswählen.';
          return;
        }
        screen('Auswahl bestätigen', choose);
        note('Diese Änderungen werden für alle sichtbar. Der bisherige Stand bleibt im Verlauf.');
        for (const item of selected) note(item.settings ? config(item.next) :
          (item.prev ? 'Ändern · ' : 'Hinzufügen · ') + description(item.next));
        button(actions, 'Wiederherstellen', async () => {
          if (busy) return;
          busy = true;
          for (const b of actions.children) b.disabled = true;
          status.textContent = 'Speichert …';
          let error;
          try { error = await commit(state); } catch { error = 'Bitte neu laden und den Datenstand prüfen.'; }
          if (error && sheet.isConnected) {
            busy = false;
            status.textContent = error;
            actions.firstChild.disabled = false;
          }
        }, true);
      }
      choose();
    }
    sources();
  }

  window.PadelRestore = { open, compare };
})();
