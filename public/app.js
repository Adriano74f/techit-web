// Tech IT – script du navigateur
(() => {
  const $ = (s) => document.querySelector(s);
  const fill = (key, value) => document.querySelectorAll(`[data-fill="${key}"]`).forEach((el) => { el.textContent = value; });
  const nf = new Intl.NumberFormat('fr-FR');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Trajet de la requête (héros) ----------
  async function runTrace() {
    const trace = $('.trace');
    const t0 = performance.now();
    try {
      const res = await fetch('/api/stats', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Base indisponible');
      const rtt = Math.round(performance.now() - t0);

      fill('app', data.app);
      fill('region', data.region);
      fill('db', data.db);
      ['clients', 'entreprises', 'produits', 'commandes'].forEach((k) => fill(k, nf.format(data[k])));

      trace.classList.add('is-running');
      const done = () => {
        trace.classList.add('is-done');
        fill('rtt', `${rtt} ms`);
        fill('dbMs', `${data.dbMs} ms`);
      };
      if (reduceMotion) done(); else setTimeout(done, 1600);
    } catch (err) {
      trace.classList.add('is-error');
      fill('rtt', 'indisponible');
      fill('dbMs', 'indisponible');
      $('#trace-legende').textContent = err.message;
    }
  }

  // ---------- Statut de la base (en-tête) ----------
  async function checkHealth() {
    const box = $('#status');
    const text = box.querySelector('.status-text');
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const data = await res.json();
      const ok = res.ok && data.db === 'ok';
      box.classList.toggle('is-ok', ok);
      box.classList.toggle('is-down', !ok);
      text.textContent = ok ? `Base en ligne (${data.latenceMs} ms)` : 'Base indisponible';
    } catch {
      box.classList.remove('is-ok');
      box.classList.add('is-down');
      text.textContent = 'Site injoignable';
    }
  }

  // ---------- Annuaire clients ----------
  const PAGE = 12;
  const state = { q: '', offset: 0, total: 0, seq: 0 };
  const rows = $('#rows');
  const count = $('#count');
  const msg = $('#msg');
  const more = $('#more');

  function highlight(text, q) {
    const span = document.createElement('span');
    if (!q) { span.textContent = text; return span; }
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) { span.textContent = text; return span; }
    span.append(text.slice(0, i));
    const m = document.createElement('mark');
    m.textContent = text.slice(i, i + q.length);
    span.append(m, text.slice(i + q.length));
    return span;
  }

  function addRow(c, q) {
    const tr = document.createElement('tr');
    const td1 = document.createElement('td');
    td1.append(highlight(c.entreprise || '', q));
    const td2 = document.createElement('td');
    td2.append(highlight(`${c.prenom} ${c.nom}`, q));
    const td3 = document.createElement('td');
    td3.className = 'mono';
    td3.textContent = c.telephone || '';
    tr.append(td1, td2, td3);
    rows.append(tr);
  }

  async function loadClients(append) {
    const seq = ++state.seq;
    if (!append) state.offset = 0;
    more.disabled = true;
    msg.classList.remove('is-error');
    msg.textContent = append ? '' : 'Chargement…';
    try {
      const url = `/api/clients?q=${encodeURIComponent(state.q)}&offset=${state.offset}&limit=${PAGE}`;
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();
      if (seq !== state.seq) return; // une recherche plus récente a pris le relais
      if (!res.ok) throw new Error(data.error || 'Base indisponible');

      if (!append) rows.textContent = '';
      data.items.forEach((c) => addRow(c, state.q));
      state.total = data.total;
      state.offset += data.items.length;

      const shown = state.offset;
      count.textContent = state.q
        ? `${nf.format(data.total)} résultat${data.total > 1 ? 's' : ''} pour « ${state.q} », ${nf.format(shown)} affiché${shown > 1 ? 's' : ''}`
        : `${nf.format(shown)} clients affichés sur ${nf.format(data.total)}`;
      msg.textContent = data.total === 0
        ? `Aucun client ne correspond à « ${state.q} ». Essayez un nom d'entreprise, par exemple « Bike ».`
        : '';
      const left = data.total - shown;
      more.hidden = left <= 0;
      more.textContent = `Afficher ${Math.min(PAGE, left)} client${Math.min(PAGE, left) > 1 ? 's' : ''} de plus`;
    } catch (err) {
      if (seq !== state.seq) return;
      msg.classList.add('is-error');
      msg.textContent = err.message;
      more.hidden = true;
    } finally {
      more.disabled = false;
    }
  }

  let timer;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.q = e.target.value.trim(); loadClients(false); }, 300);
  });
  more.addEventListener('click', () => loadClients(true));

  runTrace();
  checkHealth();
  setInterval(checkHealth, 30000);
  loadClients(false);
})();
