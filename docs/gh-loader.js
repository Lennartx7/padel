// Padel-Saison · © 2026 Lennartx7 · Alle Rechte vorbehalten.
// GitHub-Pages-Ersatz für die Artifact-Laufzeit (window.claude): liest data.json, speichert per GitHub-API.
(() => {
  const OWNER = 'Lennartx7', REPO = 'padel', FILE = 'data.json', REPO_PATH = 'docs/data.json', KEY = 'padel-gh-token';
  const OWNER_ID = 350206001; // Öffentliche GitHub-Konto-ID von Lennartx7.
  const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
  const $ = id => document.getElementById(id);
  let token = null, expired = false;
  // Nur der beim Start angezeigte API-Stand darf die Basis eines Schreibvorgangs sein.
  let base = null, saving = false;
  try { token = localStorage.getItem(KEY) } catch (e) {}
  const hdr = (key = token) => ({ Authorization: 'Bearer ' + key, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
  const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
  const b64enc = s => { const u = new TextEncoder().encode(s); let r = ''; for (let i = 0; i < u.length; i += 8192) r += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(r) };

  const players = new Set(['Lennart', 'Steven', 'Elia', 'JB']);
  function matchIds(text) {
    const data = JSON.parse(text);
    if (!Number.isInteger(data?.cfg?.season) || data.cfg.season < 1 || !Array.isArray(data.matches))
      throw new Error('Ungültige Saisondaten');
    const ids = new Set();
    for (const match of data.matches) {
      if (typeof match?.id !== 'string' || !match.id || ids.has(match.id) ||
          !Number.isInteger(match.season) || match.season < 1 || !Number.isFinite(match.at) ||
          !/^\d{4}-\d\d-\d\d$/.test(match.date) ||
          !Array.isArray(match.a) || match.a.length !== 2 || !Array.isArray(match.b) || match.b.length !== 2 ||
          new Set([...match.a, ...match.b]).size !== 4 || [...match.a, ...match.b].some(name => !players.has(name)) ||
          !Array.isArray(match.sets) || !match.sets.length || match.sets.length > 3 ||
          match.sets.some(pair => !Array.isArray(pair) || pair.length !== 2 ||
            pair.some(v => !Number.isInteger(v) || v < 0 || v > 20)))
        throw new Error('Fehlendes oder doppeltes Match');
      ids.add(match.id);
    }
    return ids;
  }

  // Auch das Lesen des Antwortinhalts begrenzen, wenn das Handy das Netz wechselt.
  async function timedRead(read) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try { return await read(controller.signal) }
    finally { clearTimeout(timer) }
  }

  async function readOwner(signal) {
    const r = await fetch(`${API}/contents/${REPO_PATH}?t=${Date.now()}`, { headers: hdr(), signal, cache: 'no-store' });
    if (r.status === 401) {
      try { localStorage.removeItem(KEY) } catch (e) {}
      token = null; expired = true;
    }
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const j = await r.json();
    if (!/^[a-f0-9]{40}$/i.test(j.sha) || typeof j.content !== 'string')
      throw new Error('Dateiversion fehlt');
    const text = b64dec(j.content);
    return { text, sha: j.sha, ids: matchIds(text) };
  }

  async function readData(signal, initial = false) {
    if (token) {
      try { return await readOwner(signal) }
      catch (e) {
        // Einen bestätigten Stand nie durch die eventuell ältere Pages-Kopie ersetzen.
        if (token && (!initial || lastSuccess)) throw e;
      }
    }
    const r = await fetch(`${FILE}?t=${Date.now()}`, { signal, cache: 'no-store' });
    if (!r.ok) throw new Error('Ergebnisse nicht erreichbar');
    const text = await r.text();
    matchIds(text);
    return { text };
  }

  let permissionFailed = false, verified = false;
  // Die App lässt nur den Eigentümer eintragen. GitHub prüft beim PUT die Rechte des Schlüssels.
  async function canPush(key = token) {
    if (!key) return false;
    try {
      const allowed = await timedRead(async signal => {
        async function read(url) {
          const r = await fetch(url, { headers: hdr(key), signal, cache: 'no-store', redirect: 'error' });
          if (!r.ok) throw new Error('GitHub ' + r.status);
          return r.json();
        }
        const [user, repo] = await Promise.all([read('https://api.github.com/user'), read(API)]);
        return user.id === OWNER_ID && repo.owner?.id === OWNER_ID && repo.permissions?.push === true;
      });
      permissionFailed = false;
      return allowed;
    } catch (e) {
      permissionFailed = true;
      return false;
    }
  }

  const conflict = () => Object.assign(new Error('Datenstand geändert'), { code: 'conflict' });
  // Alte Versionen nur lesen. Die Schreibbasis bleibt immer der bestätigte aktuelle Stand.
  function currentSnapshot() {
    if (!verified || !base || !token || localStorage.getItem(KEY) !== token) throw conflict();
    return base.text;
  }

  async function historyRead(url) {
    currentSnapshot();
    return timedRead(async signal => {
      const r = await fetch(url, { headers: hdr(), signal, cache: 'no-store', redirect: 'error' });
      if (!r.ok) throw new Error('GitHub ' + r.status);
      const data = await r.json();
      currentSnapshot();
      return data;
    });
  }

  const art = {
    currentSnapshot,
    async versions(page = 1) {
      if (!Number.isSafeInteger(page) || page < 1) throw new Error('Ungültige Seite');
      const list = await historyRead(`${API}/commits?path=${encodeURIComponent(REPO_PATH)}&per_page=20&page=${page}`);
      return list.map(entry => {
        const date = entry.commit.committer.date;
        if (!/^[a-f0-9]{40}$/.test(entry.sha) || !Number.isFinite(Date.parse(date))) throw new Error('Version fehlt');
        return { sha: entry.sha, date };
      });
    },
    async snapshotAt(ref) {
      if (!/^[a-f0-9]{40}$/.test(ref)) throw new Error('Version fehlt');
      const file = await historyRead(`${API}/contents/${REPO_PATH}?ref=${ref}`);
      return b64dec(file.content);
    },
    async publish(html, { removeId } = {}) {
      if (!base || !token || saving) throw conflict();
      const m = html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/);
      if (!m) throw new Error('kein data-Block');
      const ids = matchIds(m[1]);
      // Nur explizites Löschen oder Rückgängig darf genau diese eine ID entfernen.
      for (const id of base.ids) if (!ids.has(id) && id !== removeId) throw conflict();

      saving = true;
      try {
        const [latest, allowed] = await Promise.all([timedRead(readOwner), canPush()]);
        if (!allowed || !token || localStorage.getItem(KEY) !== token)
          throw Object.assign(new Error('Schreibzugriff nicht bestätigt'), { code: 'denied' });
        if (latest.sha !== base.sha || latest.text !== base.text) throw conflict();
        // Auch wenn sich nach der Vorprüfung etwas ändert, gilt die ursprüngliche Version.
        const r = await fetch(`${API}/contents/${REPO_PATH}`, {
          method: 'PUT', headers: hdr(),
          body: JSON.stringify({ message: 'Ergebnis gespeichert', content: b64enc(m[1]), sha: base.sha })
        });
        if (r.status === 409 || r.status === 422) throw conflict();
        if (!r.ok) throw new Error('GitHub ' + r.status);
        base = null;
        // Rückgängig gehört nur zu genau dem Stand, den dieser Tab gespeichert hat.
        try {
          const saved = await r.json();
          if (saved.content?.sha) sessionStorage.setItem('padel-saved-sha', saved.content.sha);
        } catch (e) { /* Das Schreiben war erfolgreich, auch ohne Rückgängig. */ }
        reload();
      } finally { saving = false }
    }
  };

  // Speichern-Knopf für Bild, Video und Sicherung, wo der Browser keine Dateien teilen kann (z. B. Desktop)
  let canShareFiles = false;
  try { canShareFiles = !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }) } catch (e) {}
  const downloads = {
    async save({ filename, data }) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(data); a.download = filename;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000);
    }
  };

  let applyResults, initialRead;
  window.claude = {
    onResults(fn) { applyResults = fn },
    saveNoticeReady() { afterSave = false; if (deferred && !blocked()) check() },
    resumeSync() { if (deferred) check() },
    use: async n => {
      if (n === 'artifact') {
        // Eine frühe Lesekopie darf nie Rechte oder die Version zum Speichern liefern.
        await initialRead;
        verified = !!base && await canPush();
        return verified ? art : null;
      }
      if (n === 'user') return { canEdit: () => verified && !!base && !!token };
      if (n === 'downloads' && !canShareFiles) return downloads;
      throw new Error('nicht verfügbar');
    }
  };

  function footer() {
    const f = document.createElement('div');
    f.id = 'ghFoot';
    f.style.cssText = 'text-align:center;padding:8px 16px calc(' + (token ? 104 : 24) + 'px + env(safe-area-inset-bottom))';
    const b = document.createElement('button');
    b.className = token || expired ? 'btn sec' : 'btn';
    // Zuschauer sehen nur einen unauffälligen Link, Lennart einen echten Knopf
    b.style.cssText = 'font-size:14px;min-height:44px' + (token || expired ? '' : ';background:none;border:0;color:#5B6472;text-decoration:underline');
    b.textContent = token ? 'Eintragen auf diesem Gerät beenden' : expired ? 'Schlüssel abgelaufen, neu freischalten' : 'Eintragen (nur Lennart)';
    b.onclick = async () => {
      if (token) { try { localStorage.removeItem(KEY) } catch (e) {} return location.reload() }
      const t = (prompt('GitHub-Schlüssel einfügen') || '').trim();
      if (!t) return;
      if (!(await canPush(t))) {
        alert(permissionFailed ? 'Zugriff konnte nicht geprüft werden. Bitte erneut versuchen.' : 'Nur Lennarts GitHub-Konto mit Schreibzugriff kann Ergebnisse eintragen.');
        return;
      }
      try { localStorage.setItem(KEY, t) } catch (e) { alert('Der Schlüssel konnte auf diesem Gerät nicht gespeichert werden.'); return }
      location.reload();
    };
    f.appendChild(b);
    const c = document.createElement('p');
    c.style.cssText = 'margin:8px 0 0;font-size:12px;color:#5B6472';
    c.textContent = '© 2026 Lennartx7 · Alle Rechte vorbehalten';
    f.appendChild(c);
    document.body.appendChild(f);
  }

  let dataTxt = null, checking = false, deferred = false, reloading = false;
  const version = document.documentElement?.dataset?.version;
  // Nach erfolgreichem Wechsel bleibt der normale Link teilbar.
  if (version) {
    const current = new URL(location.href);
    if (current.searchParams.get('padel-v') === version) {
      current.searchParams.delete('padel-v');
      try { history.replaceState(history.state, '', current.href) } catch (e) { /* Link mit Kennung behalten. */ }
    }
  }
  let nextVersionCheck = 0, versionBusy = false, retryVersion = false, wakePending = false;
  let afterSave = false;
  const actionOpen = () => afterSave || document.querySelectorAll?.('.toast.action').length > 0;
  const blocked = () => document.hidden || saving || reloading || !!$('layer')?.innerHTML || actionOpen();

  // Zeit und Lesekopie gehören zusammen. Nie eine Schreibbasis aus dem Speicher erzeugen.
  const cacheKey = token ? 'padel-sync-owner' : 'padel-sync-guest';
  const refresh = $('refreshResults');
  let lastSuccess = null, failed = false, feedbackTimer;
  function restoreCopy() {
    try {
      const copy = JSON.parse(sessionStorage.getItem(cacheKey));
      if (!Number.isSafeInteger(copy?.at) || copy.at <= 0 || copy.at > Date.now() || typeof copy.text !== 'string') return;
      matchIds(copy.text);
      dataTxt = copy.text;
      lastSuccess = new Date(copy.at);
    } catch (e) { /* Bei fehlendem Speicher bleibt die eingebettete Kopie verfügbar. */ }
  }

  function confirmed() {
    lastSuccess = new Date();
    failed = false;
    try { sessionStorage.setItem(cacheKey, JSON.stringify({ at: lastSuccess.getTime(), text: dataTxt })) }
    catch (e) { /* Im geöffneten Tab funktioniert der Abgleich auch ohne Speicher. */ }
  }

  function showSync() {
    if (!refresh) return;
    refresh.disabled = checking || reloading;
    const issue = $('syncIssue'), time = $('syncTime');
    const message = failed ? 'Abruf fehlgeschlagen' : '';
    if (issue.textContent !== message) issue.textContent = message;
    if (!lastSuccess) {
      time.textContent = dataTxt ? 'Öffentliche Lesekopie' : 'Ersatzstand der App';
      return;
    }
    const day = lastSuccess.toDateString() === new Date().toDateString() ? '' : lastSuccess.toLocaleDateString('de-DE') + ', ';
    time.dateTime = lastSuccess.toISOString();
    time.textContent = 'Letzter Abgleich ' + day + lastSuccess.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }

  function reload() {
    reloading = true;
    location.reload();
  }

  // Bei schwankendem Netz die gleiche Wiederherstellung nicht alle fünf Sekunden starten.
  function recoverAccess(sha) {
    try {
      const key = 'padel-recovery';
      const last = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (last?.sha === sha && Date.now() - last.at < 60000) {
        if (base) permissionFailed = true;
        return;
      }
      sessionStorage.setItem(key, JSON.stringify({ sha, at: Date.now() }));
    } catch (e) {}
    reload();
  }

  // Nur bei einer anderen Kennung die vollständige Seite mit frischem Cache-Schlüssel prüfen.
  async function checkVersion() {
    if (!version || versionBusy || Date.now() < nextVersionCheck) return;
    versionBusy = true;
    const now = Date.now();
    nextVersionCheck = now + 60000;
    try {
      const target = await timedRead(async signal => {
        const r = await fetch('version.txt', { signal, cache: 'no-store', redirect: 'error' });
        if (!r.ok) return;
        const id = (await r.text()).trim();
        if (!/^[a-f0-9]{16}$/.test(id)) return;
        if (id === version) {
          nextVersionCheck = now + 300000;
          return;
        }
        // Nach einer veralteten Navigation frühestens fünf Minuten später erneut versuchen.
        const url = new URL(location.href);
        const stale = url.searchParams.get('padel-v') === id;
        let last = 0;
        try { last = Number(sessionStorage.getItem('padel-rl')) } catch (e) {}
        if (last > 0 && last <= now && now - last < 300000) { nextVersionCheck = last + 300000; return }
        if (stale && !last) return;
        if (stale) url.searchParams.delete('padel-v');
        else url.searchParams.set('padel-v', id);
        // Während eines Pages-Rollouts können Kennung und HTML kurz auseinanderliegen.
        const page = await fetch(url.href, { signal, cache: 'reload', redirect: 'error' });
        if (!page.ok) return;
        const html = await page.text();
        if (html.includes('<html lang="de" data-version="' + id + '">') &&
            html.includes('<script type="text/plain" id="app">') && html.trimEnd().endsWith('</html>')) return url;
      });
      if (!target) return;
      if (blocked()) { nextVersionCheck = 0; deferred = true; return }
      try { sessionStorage.setItem('padel-rl', Date.now()) } catch (e) { /* Der URL-Parameter bleibt als Schutz. */ }
      location.replace(target.href);
      reloading = true;
    } catch (e) { /* Beim nächsten Abgleich erneut versuchen. */ }
    finally {
      versionBusy = false;
      if (retryVersion) {
        retryVersion = false;
        if (!reloading && nextVersionCheck <= now + 60000) {
          nextVersionCheck = 0;
          if (blocked()) deferred = true;
          else checkVersion();
        }
      }
    }
  }

  function wake() {
    if (checking) wakePending = true;
    else check();
  }

  async function check(manual = false) {
    if (blocked()) { deferred = true; return }
    if (checking) return;
    checking = true;
    deferred = false;
    if (manual) {
      clearTimeout(feedbackTimer);
      $('refreshLabel').textContent = 'Prüfe …';
    }
    showSync();
    checkVersion();
    try {
      const d = await timedRead(readData);
      const recovered = d.sha && base && permissionFailed && await canPush();
      if (blocked()) {
        if (recovered) permissionFailed = true;
        deferred = true;
        return;
      }
      // Eine neue Schreibbasis nur beim vollständigen Start der App übernehmen.
      if (d.sha) {
        if (base && (base.sha !== d.sha || dataTxt !== d.text)) return reload();
        if (!base || recovered) return recoverAccess(d.sha);
      } else {
        if (base) {
          if (expired) reload();
          return;
        }
        if (d.text !== dataTxt) {
          if (!applyResults) return reload();
          applyResults(d.text);
          $('data').textContent = d.text.replace(/</g, '\\u003c');
          dataTxt = d.text;
        }
      }
      confirmed();
    } catch (e) {
      failed = true;
    } finally {
      checking = false;
      showSync();
      if (refresh && (manual || failed)) {
        clearTimeout(feedbackTimer);
        const label = $('refreshLabel');
        label.textContent = failed || deferred || reloading ? 'Aktualisieren' : 'Geprüft';
        if (label.textContent === 'Geprüft')
          feedbackTimer = setTimeout(() => { label.textContent = 'Aktualisieren' }, 1800);
      }
      if (wakePending) { wakePending = false; check() }
    }
  }

  function startSync() {
    // Abmelden gilt auch für weitere geöffnete Tabs.
    addEventListener('storage', event => {
      if (token && event.storageArea === localStorage && (event.key === KEY || event.key === null)) {
        token = null;
        verified = false;
        reload();
      }
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake() });
    addEventListener('pageshow', event => { if (event.persisted) { reloading = false; wake() } });
    addEventListener('online', () => {
      if (versionBusy) retryVersion = true;
      else nextVersionCheck = 0;
      wake();
    });
    setInterval(check, 60000);
    setTimeout(check, 5000);
  }

  function launch() {
    const s = document.createElement('script');
    s.textContent = $('app').textContent;
    document.body.appendChild(s);
  }

  async function loadInitial(owner, preview) {
    try {
      const loaded = await timedRead(signal => readData(signal, true));
      if (preview && loaded.text !== dataTxt) {
        // Auch beim Start keine geöffnete Detailansicht unter dem Nutzer austauschen.
        if (blocked()) { deferred = true; return }
        applyResults(loaded.text);
      }
      dataTxt = loaded.text;
      if (loaded.sha) base = loaded;
      if (owner && !base) {
        lastSuccess = null;
        failed = true;
      } else confirmed();
    } catch (e) { failed = true }
    if (dataTxt) $('data').textContent = dataTxt.replace(/</g, '\\u003c');
    try {
      const savedSha = sessionStorage.getItem('padel-saved-sha');
      sessionStorage.removeItem('padel-saved-sha');
      if (!base || savedSha !== base.sha) sessionStorage.removeItem('padel-flash');
      else afterSave = !!sessionStorage.getItem('padel-flash');
    } catch (e) {}
    if (owner && !base && !deferred) {
      const warning = document.createElement('div');
      warning.className = 'banner';
      warning.setAttribute('role', 'alert');
      warning.textContent = expired
        ? 'Zugang abgelaufen. Bitte unten erneut freischalten.'
        : 'Ergebnisse möglicherweise veraltet. Speichern bleibt bis zum nächsten erfolgreichen Abgleich gesperrt.';
      $('banner')?.before(warning);
    }
  }

  (async () => {
    restoreCopy();
    // Nach dem Speichern erst den bestätigten Stand für Rückgängig und Rückblick laden.
    let preview = !!dataTxt;
    try { if (sessionStorage.getItem('padel-saved-sha')) preview = false } catch (e) {}
    initialRead = loadInitial(!!token, preview);
    if (preview) {
      checking = true;
      $('data').textContent = dataTxt.replace(/</g, '\\u003c');
      showSync();
      launch();
    }
    await initialRead;
    checking = false;
    if (refresh) refresh.onclick = () => check(true);
    showSync();
    if (!preview) launch();
    footer();
    startSync();
    if (deferred && !blocked()) check();
  })();
})();
