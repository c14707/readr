// ReadR main app: routing and screens.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const app = $('#app');
  const LEVELS = [1, 2, 3, 4, 5, 6, 7];

  let stories = [], stats = {}, log = [];
  let libFilter = 0;

  function toast(msg, ms = 2500) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => (t.hidden = true), ms);
  }
  const fail = e => { console.error(e); toast('Error: ' + (e.message || e), 5000); };

  // ---------- data ----------
  async function loadStories() {
    const built = await (await fetch('data/stories.json')).json();
    let imp = [];
    try { imp = (await Store.imports()).map(s => ({ ...s, id: 'imp-' + s.id, imported: true, rawId: s.id })); } catch (e) { fail(e); }
    stories = [...built, ...imp].map(s => ({ ...s, words: Text.wordsOf(s.title + '\n' + s.body), chars: (s.body.match(/[㐀-鿿]/g) || []).length }));
  }
  async function loadUserData() { [stats, log] = await Promise.all([Store.wordStats(), Store.readingLog()]); }
  const est = () => Progress.estimate(stats, Store.profile.start_level || 1);

  // ---------- routing ----------
  async function route() {
    $('#popup').hidden = true;
    const [name, arg] = location.hash.slice(1).split('/');
    if (!Store.user) return viewLogin();
    $('#topbar').hidden = false;
    $('#nav-admin').hidden = !Store.profile.is_admin;
    $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === (name || 'home')));
    window.scrollTo(0, 0);
    try {
      switch (name) {
        case 'library': return viewLibrary();
        case 'read': return viewReader(decodeURIComponent(arg));
        case 'words': return viewWords(arg || 'learning');
        case 'admin': return Store.profile.is_admin ? viewAdmin() : viewHome();
        case 'settings': return viewSettings();
        default: return viewHome();
      }
    } catch (e) { fail(e); }
  }
  window.addEventListener('hashchange', route);
  // Tap anywhere outside a word or the popup to close the popup
  document.addEventListener('click', e => {
    if (!e.target.closest('#popup') && !e.target.closest('.w')) $('#popup').hidden = true;
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#popup').hidden = true; });

  // ---------- login ----------
  function viewLogin() {
    $('#topbar').hidden = true;
    app.innerHTML = `
      <section class="card narrow">
        <h1 class="logo">读 ReadR</h1>
        <p class="muted">Graded Chinese reading, HSK 1–9</p>
        ${Store.demo ? `<p class="note">Demo mode: progress is saved in this browser only. Type any name to start.</p>` : ''}
        <form id="login">
          <label>Username <input name="u" autocomplete="username" autocapitalize="none" required></label>
          ${Store.demo ? '' : `<label>Password <input name="p" type="password" autocomplete="current-password" required></label>`}
          <button class="primary">Log in</button>
        </form>
      </section>`;
    $('#login').onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await Store.login(f.u.value, f.p ? f.p.value : '');
        await Promise.all([loadUserData(), loadStories()]);
        location.hash = '#home'; route();
      } catch (err) { fail(err); }
    };
  }

  // ---------- home ----------
  function levelBars(e) {
    return LEVELS.map(l => {
      const p = e.per[l];
      const pct = p.seen ? Math.round((1 - p.rate) * 100) : 0;
      return `<div class="bar-row ${l === e.reading ? 'cur' : ''}"><span>${Text.levelShort(l)}</span>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <small>${p.seen ? pct + '% of ' + p.seen : '—'}</small></div>`;
    }).join('');
  }

  function storyCard(s, extra = '') {
    const read = log.filter(x => x.story_id === s.id).length;
    return `<a class="story" href="#read/${encodeURIComponent(s.id)}">
      <span class="lvl l${s.level}">${Text.levelShort(s.level)}</span>
      <span class="st"><b>${esc(s.title)}</b><small>${s.chars} characters${read ? ` · read ${read}×` : ''}${s.imported ? ' · imported' : ''}</small>${extra}</span>
    </a>`;
  }

  function viewHome() {
    const e = est();
    const recs = Progress.recommend(stories, stats, log, e.reading);
    const learning = Object.values(stats).filter(Progress.isLearning).length;
    const learned = Object.values(stats).filter(r => ['learned', 'known'].includes(Progress.status(r)) && r.taps > 0).length;
    app.innerHTML = `
      <h1>你好, ${esc(Store.profile.display_name || Store.profile.username)}</h1>
      <section class="grid3">
        <div class="stat"><b>${Text.levelName(e.reading)}</b><small>your reading level</small></div>
        <div class="stat"><b>${learning}</b><small>words you're learning</small></div>
        <div class="stat"><b>${log.length}</b><small>stories read</small></div>
      </section>
      <section class="card">
        <div class="row between"><h2>Read next</h2><button id="surprise" class="ghost">Pick one for me</button></div>
        <p class="muted small">Chosen for your level, and to repeat words you're learning.</p>
        <div class="stories">${recs.map(r => storyCard(r.story,
          r.learning.length ? `<small class="chips">${r.learning.slice(0, 6).map(w => `<i>${esc(w)}</i>`).join('')}${r.learning.length > 6 ? `<i>+${r.learning.length - 6}</i>` : ''}</small>` : '')).join('')
          || '<p class="muted">No stories at this level yet. Try the Library.</p>'}</div>
      </section>
      <section class="card">
        <h2>Your level</h2>
        <p class="muted small">${e.basis === 'start' ? `Based on your starting level for now. It updates as you read: words you don't tap count as known.` :
          `Share of each level's words you've met and know. A level counts as passed at 92%, after you've met at least 80 of its words. ${learned} words learned so far.`}</p>
        ${levelBars(e)}
      </section>`;
    $('#surprise').onclick = () => { if (recs[0]) location.hash = '#read/' + encodeURIComponent(recs[0].story.id); };
  }

  // ---------- library ----------
  function viewLibrary() {
    const e = est();
    const list = stories.filter(s => !libFilter || s.level === libFilter);
    app.innerHTML = `
      <h1>Library</h1>
      <div class="chips-row">
        <button data-l="0" class="${!libFilter ? 'on' : ''}">All</button>
        ${LEVELS.map(l => `<button data-l="${l}" class="${libFilter === l ? 'on' : ''} ${l === e.reading ? 'mine' : ''}">HSK ${Text.levelShort(l)}</button>`).join('')}
      </div>
      <p class="muted small">Your reading level is ${Text.levelName(e.reading)} (outlined).</p>
      <div class="stories">${list.map(s => {
        const n = [...s.words.keys()].filter(w => Progress.isLearning(stats[w])).length;
        return storyCard(s, n ? `<small class="chips"><i>${n} learning word${n > 1 ? 's' : ''}</i></small>` : '');
      }).join('') || '<p class="muted">No stories here yet.</p>'}</div>`;
    $$('[data-l]').forEach(b => b.onclick = () => { libFilter = +b.dataset.l; viewLibrary(); });
  }

  // ---------- reader ----------
  function renderText(text, s, mode) {
    return text.split(/\n+/).filter(p => p.trim()).map(p => `<p>${Text.segment(p).map(tok => {
      if (!tok.han) return esc(tok.t);
      const info = Text.lookup(tok.t);
      const r = stats[tok.t];
      const learning = Progress.isLearning(r);
      const graded = info.level === 0 || info.level >= s.level || learning;
      const show = mode === 'all' || (mode === 'graded' && graded);
      const syl = Text.syllables(tok.t, info.pinyin);
      const ruby = syl ? [...tok.t].map((ch, i) => `<ruby>${ch}<rt>${esc(syl[i])}</rt></ruby>`).join('')
                       : `<ruby>${tok.t}<rt>${esc(info.pinyin)}</rt></ruby>`;
      return `<span class="w${show ? ' py' : ''}${learning ? ' lrn' : ''}" data-w="${tok.t}">${ruby}</span>`;
    }).join('')}</p>`).join('');
  }

  function viewReader(id) {
    const s = stories.find(x => x.id === id);
    if (!s) { app.innerHTML = '<p>Story not found.</p>'; return; }
    let mode = Store.profile.pinyin_mode || 'graded';
    const tapped = new Set();
    const learningHere = [...s.words.keys()].filter(w => Progress.isLearning(stats[w]));

    const draw = () => {
      app.innerHTML = `
        <div class="reader-bar">
          <a href="#library" class="ghost">← Library</a>
          <div class="seg" role="group" aria-label="Pinyin">
            ${['all', 'graded', 'none'].map(m => `<button data-m="${m}" class="${mode === m ? 'on' : ''}">${{ all: 'All pinyin', graded: 'Graded', none: 'None' }[m]}</button>`).join('')}
          </div>
          <div class="seg"><button data-z="-1">A−</button><button data-z="1">A+</button></div>
        </div>
        <article class="reader" style="font-size:${Store.fontSize || 26}px">
          <div class="meta"><span class="lvl l${s.level}">${Text.levelShort(s.level)}</span> ${s.chars} characters
            ${learningHere.length ? ` · <span class="lrn-key">underlined</span> = ${learningHere.length} word${learningHere.length > 1 ? 's' : ''} you're learning` : ''}</div>
          <h1 class="zh">${renderText(s.title, s, mode)}</h1>
          <div class="zh body">${renderText(s.body, s, mode)}</div>
          ${s.en ? `<details class="en"><summary>English summary</summary><p>${esc(s.en)}</p></details>` : ''}
          ${s.source ? `<p class="muted small">Source: ${esc(s.source)}</p>` : ''}
          <button id="finish" class="primary big">I finished reading ✓</button>
          <p class="muted small center">Tap any word you don't know. Words you don't tap count as known.</p>
        </article>`;
      $$('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; Store.updateProfile({ pinyin_mode: mode }).catch(fail); draw(); });
      $$('[data-z]').forEach(b => b.onclick = () => { Store.fontSize = Math.max(16, Math.min(44, (Store.fontSize || 26) + 3 * b.dataset.z)); $('.reader').style.fontSize = Store.fontSize + 'px'; });
      tapped.forEach(w => $$(`.w[data-w="${w}"]`).forEach(el => el.classList.add('tapped')));
      $('.reader').onclick = ev => {
        const el = ev.target.closest('.w'); if (!el) return;
        onTap(el.dataset.w, s, tapped);
      };
      $('#finish').onclick = () => finish(s, tapped, learningHere);
    };
    draw();
  }

  function onTap(word, s, tapped) {
    const info = Text.lookup(word);
    const first = !tapped.has(word);
    if (first) {
      tapped.add(word);
      $$(`.w[data-w="${word}"]`).forEach(el => el.classList.add('tapped', 'py'));
      // Count once per reading, so re-checking a word in the same story isn't double-counted
      Store.tapWord(word, info.level).then(() => {
        const r = stats[word] || { word, level: info.level, taps: 0, seen: 0, seen_since_tap: 0, known: false };
        r.taps++; r.seen_since_tap = 0; r.known = false; stats[word] = r;
        if (!$('#popup').hidden && $('#popup').dataset.w === word) showPopup(word, info);
      }).catch(fail);
    }
    showPopup(word, info);
  }

  function showPopup(word, info) {
    const r = stats[word];
    const p = $('#popup');
    p.dataset.w = word;
    p.innerHTML = `
      <button class="x" aria-label="Close">×</button>
      <div class="pw"><span class="zh">${esc(word)}</span> <button class="say" aria-label="Listen">🔊</button></div>
      <div class="pp">${esc(info.pinyin)}</div>
      <div class="pm">${esc(info.meaning) || '<span class="muted">No dictionary entry. Shown character by character.</span>'}</div>
      <div class="pmeta"><span class="lvl l${info.level}">${info.level ? Text.levelShort(info.level) : '—'}</span> ${Text.levelName(info.level)}
        ${r && r.taps ? ` · tapped ${r.taps}×` : ''}</div>
      ${info.meaning === '' && [...word].length > 1 ? `<div class="pm small">${[...word].map(ch => { const c = Text.lookup(ch); return `${esc(ch)} ${esc(c.pinyin)} ${esc(c.meaning)}`; }).join('<br>')}</div>` : ''}
      <button class="ghost known">I actually know this</button>`;
    p.hidden = false;
    $('.x', p).onclick = () => (p.hidden = true);
    $('.say', p).onclick = () => speak(word);
    $('.known', p).onclick = async () => {
      try { await Store.setKnown(word, true); if (stats[word]) stats[word].known = true; p.hidden = true; toast('Marked as known'); } catch (e) { fail(e); }
    };
  }

  function speak(text) {
    if (!window.speechSynthesis) return toast('Speech is not supported on this device');
    const u = new SpeechSynthesisUtterance(text); u.lang = 'zh-CN'; u.rate = 0.8;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }

  async function finish(s, tapped, learningHere) {
    const btn = $('#finish'); btn.disabled = true; btn.textContent = 'Saving…';
    try {
      const words = [...s.words].map(([w, l]) => ({ w, l }));
      await Store.recordSeen(words);
      await Store.logReading({ story_id: s.id, level: s.level, taps: tapped.size, words: words.length });
      await loadUserData();
      const practiced = learningHere.filter(w => !tapped.has(w));
      const nowLearned = practiced.filter(w => Progress.status(stats[w]) === 'learned');
      $('#popup').hidden = true;
      app.innerHTML = `
        <section class="card narrow center">
          <h1>做得好！Well done</h1>
          <p>${words.length} different words read. You tapped <b>${tapped.size}</b>.</p>
          ${practiced.length ? `<p>You read <b>${practiced.length}</b> learning word${practiced.length > 1 ? 's' : ''} without tapping: ${practiced.map(esc).join(' ')}</p>` : ''}
          ${nowLearned.length ? `<p class="good">Learned (${Progress.LEARNED_AFTER} readings without a tap): ${nowLearned.map(esc).join(' ')}</p>` : ''}
          ${tapped.size ? `<p class="muted">New words to practise: ${[...tapped].map(esc).join(' ')}</p>` : ''}
          <div class="row center"><a class="primary" href="#home">Read next →</a><a class="ghost" href="#words">My words</a></div>
        </section>`;
    } catch (e) { btn.disabled = false; btn.textContent = 'I finished reading ✓'; fail(e); }
  }

  // ---------- my words ----------
  function viewWords(tab) {
    const rows = Object.values(stats).filter(r => r.taps > 0 || r.known);
    const groups = { learning: [], learned: [], known: [] };
    for (const r of rows) { const st = Progress.status(r); if (groups[st]) groups[st].push(r); }
    groups.learning.sort((a, b) => b.taps - a.taps || (b.last_tapped || '').localeCompare(a.last_tapped || ''));
    const list = groups[tab] || [];
    app.innerHTML = `
      <h1>My words</h1>
      <div class="chips-row">
        ${['learning', 'learned', 'known'].map(t => `<a href="#words/${t}" class="${t === tab ? 'on' : ''}">${t[0].toUpperCase() + t.slice(1)} (${groups[t].length})</a>`).join('')}
      </div>
      <p class="muted small">${{
        learning: 'Words you tapped. New stories are picked to show you these again.',
        learned: `Words you read ${Progress.LEARNED_AFTER} times without tapping, after once not knowing them.`,
        known: 'Words you marked as known.' }[tab]}</p>
      <table class="words"><thead><tr><th>Word</th><th>Meaning</th><th>HSK</th><th title="times tapped">Taps</th><th title="stories it appeared in">Seen</th><th></th></tr></thead>
      <tbody>${list.map(r => { const i = Text.lookup(r.word); return `<tr>
        <td><span class="zh">${esc(r.word)}</span><br><small>${esc(i.pinyin)}</small></td>
        <td class="small">${esc(i.meaning)}</td><td>${i.level ? Text.levelShort(i.level) : '—'}</td>
        <td>${r.taps}</td><td>${r.seen}</td>
        <td>${tab === 'learning' ? `<button class="ghost sm" data-k="${esc(r.word)}">Know it</button>` : `<button class="ghost sm" data-u="${esc(r.word)}">Relearn</button>`}</td></tr>`; }).join('')
        || '<tr><td colspan="6" class="muted">Nothing here yet.</td></tr>'}</tbody></table>`;
    $$('[data-k]').forEach(b => b.onclick = async () => { try { await Store.setKnown(b.dataset.k, true); stats[b.dataset.k].known = true; viewWords(tab); } catch (e) { fail(e); } });
    $$('[data-u]').forEach(b => b.onclick = async () => {
      try { await Store.setKnown(b.dataset.u, false); Object.assign(stats[b.dataset.u], { known: false, seen_since_tap: 0 }); if (!stats[b.dataset.u].taps) stats[b.dataset.u].taps = 1; viewWords(tab); } catch (e) { fail(e); }
    });
  }

  // ---------- settings ----------
  function viewSettings() {
    const p = Store.profile;
    app.innerHTML = `
      <h1>Settings</h1>
      <section class="card">
        <form id="prefs">
          <label>Display name <input name="display_name" value="${esc(p.display_name || '')}"></label>
          <label>Starting level (used until there's enough reading data)
            <select name="start_level">${LEVELS.map(l => `<option value="${l}" ${l === p.start_level ? 'selected' : ''}>${Text.levelName(l)}</option>`).join('')}</select></label>
          <label>Default pinyin
            <select name="pinyin_mode">${[['all', 'All words'], ['graded', 'Graded words only (this level and above, plus words I\'m learning)'], ['none', 'None']].map(([v, t]) => `<option value="${v}" ${v === p.pinyin_mode ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <button class="primary">Save</button>
        </form>
      </section>
      ${Store.demo ? `<section class="card"><h2>Demo mode</h2><p class="muted small">Not connected to Supabase. Progress is stored in this browser.</p>
        <button id="resetdemo" class="ghost">Clear my demo progress</button></section>` : `
      <section class="card"><h2>Change password</h2>
        <form id="pw"><label>New password <input name="pw" type="password" minlength="6" autocomplete="new-password" required></label><button class="primary">Change</button></form></section>`}
      <p><button id="logout" class="ghost">Log out (${esc(p.username)})</button></p>`;
    $('#prefs').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try { await Store.updateProfile({ display_name: f.display_name.value, start_level: +f.start_level.value, pinyin_mode: f.pinyin_mode.value }); toast('Saved'); } catch (err) { fail(err); }
    };
    if ($('#pw')) $('#pw').onsubmit = async e => { e.preventDefault(); try { await Store.changePassword(e.target.pw.value); e.target.reset(); toast('Password changed'); } catch (err) { fail(err); } };
    if ($('#resetdemo')) $('#resetdemo').onclick = async () => { Store.resetDemo(); await loadUserData(); toast('Cleared'); };
    $('#logout').onclick = async () => { await Store.logout(); stats = {}; log = []; location.hash = ''; route(); };
  }

  // ---------- admin ----------
  async function viewAdmin() {
    app.innerHTML = `
      <h1>Admin</h1>
      <section class="card"><h2>Users</h2><div id="users"><p class="muted">Loading…</p></div></section>
      <section class="card"><h2>Add a user</h2>
        <form id="newuser" class="cols">
          <label>Username <input name="username" autocapitalize="none" pattern="[a-zA-Z0-9_.\\-]{2,30}" required></label>
          <label>Display name <input name="display_name"></label>
          <label>Password <input name="password" minlength="6" required></label>
          <label>Starting level <select name="start_level">${LEVELS.map(l => `<option value="${l}">${Text.levelName(l)}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" name="is_admin"> Admin</label>
          <button class="primary">Create user</button>
        </form></section>
      <section class="card"><h2>Import a text</h2>
        <p class="muted small">Paste any Chinese text for the family to read. It's stored in your private database, not on GitHub.</p>
        <form id="imp">
          <label>Title <input name="title" required></label>
          <label>Level <select name="level">${LEVELS.map(l => `<option value="${l}">${Text.levelName(l)}</option>`).join('')}</select></label>
          <label>Text <textarea name="body" rows="8" required></textarea></label>
          <label>Source (optional) <input name="source"></label>
          <p id="impcheck" class="small muted"></p>
          <button class="primary">Add to library</button>
        </form>
        <div id="implist"></div></section>`;

    const loadUsers = async () => {
      try {
        const { users } = await Store.admin('list');
        $('#users').innerHTML = `<table class="words"><thead><tr><th>User</th><th>Level</th><th>Stories</th><th>Learning</th><th></th></tr></thead><tbody>
          ${users.map(u => `<tr><td><b>${esc(u.display_name)}</b><br><small>${esc(u.username)}${u.is_admin ? ' · admin' : ''}</small></td>
            <td>${Text.levelShort(u.start_level)}</td><td>${u.stories}</td><td>${u.learning}</td>
            <td class="acts"><button class="ghost sm" data-a="reset" data-id="${u.id}">New password</button>
              <button class="ghost sm" data-a="reset_progress" data-id="${u.id}" data-n="${esc(u.username)}">Reset progress</button>
              ${u.id === Store.user.id ? '' : `<button class="danger sm" data-a="delete" data-id="${u.id}" data-n="${esc(u.username)}">Delete</button>`}</td></tr>`).join('')}
          </tbody></table>`;
        $$('[data-a]').forEach(b => b.onclick = async () => {
          const a = b.dataset.a, id = b.dataset.id;
          try {
            if (a === 'reset') {
              const pw = prompt('New password (at least 6 characters):'); if (!pw) return;
              await Store.admin('reset', { id, password: pw }); toast('Password changed');
            } else if (a === 'delete') {
              if (!confirm(`Delete ${b.dataset.n} and all their progress? This can't be undone.`)) return;
              await Store.admin('delete', { id }); toast('Deleted'); loadUsers();
            } else if (a === 'reset_progress') {
              if (!confirm(`Erase all reading progress for ${b.dataset.n}?`)) return;
              await Store.admin('reset_progress', { id }); toast('Progress reset'); loadUsers();
            }
          } catch (e) { fail(e); }
        });
      } catch (e) { $('#users').innerHTML = `<p class="note">${esc(e.message)}</p>`; }
    };

    const loadImports = () => {
      const imp = stories.filter(s => s.imported);
      $('#implist').innerHTML = imp.length ? `<h3>Imported texts</h3>${imp.map(s => `<div class="row between imp"><span>${esc(s.title)} · ${Text.levelName(s.level)}</span>
        <button class="danger sm" data-del="${esc(s.rawId)}">Remove</button></div>`).join('')}` : '';
      $$('[data-del]').forEach(b => b.onclick = async () => {
        if (!confirm('Remove this text from the library?')) return;
        try { await Store.deleteImport(b.dataset.del); await loadStories(); loadImports(); } catch (e) { fail(e); }
      });
    };

    $('#newuser').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try {
        await Store.admin('create', { username: f.username.value, display_name: f.display_name.value, password: f.password.value, start_level: +f.start_level.value, is_admin: f.is_admin.checked });
        toast(`Created ${f.username.value}`); f.reset(); loadUsers();
      } catch (err) { fail(err); }
    };
    // Live check: how much of the pasted text is at or below the chosen level
    const check = () => {
      const f = $('#imp'); const words = Text.wordsOf(f.body.value); if (!words.size) { $('#impcheck').textContent = ''; return; }
      const lv = +f.level.value; let ok = 0;
      for (const [, l] of words) if (l && l <= lv) ok++;
      $('#impcheck').textContent = `${words.size} different words · ${Math.round(ok / words.size * 100)}% are HSK ${Text.levelShort(lv)} or below.`;
    };
    $('#imp').oninput = check;
    $('#imp').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try {
        await Store.addImport({ title: f.title.value.trim(), level: +f.level.value, body: f.body.value.trim(), source: f.source.value.trim() || null });
        f.reset(); $('#impcheck').textContent = ''; await loadStories(); loadImports(); toast('Added to library');
      } catch (err) { fail(err); }
    };
    loadUsers(); loadImports();
  }

  // ---------- start ----------
  (async () => {
    try {
      await Promise.all([Text.load(), Store.init()]);
      if (Store.user) await Promise.all([loadUserData(), loadStories()]);
      route();
    } catch (e) { app.innerHTML = `<p class="note">Couldn't start: ${esc(e.message)}</p>`; console.error(e); }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
})();
