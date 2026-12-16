// Data layer. Uses Supabase when config.js is filled in, otherwise a local "demo mode" in this browser.
const Store = (() => {
  const cfg = window.READR_CONFIG || {};
  const DOMAIN = 'example.com'; // must match supabase/functions/admin-users/index.ts
  const demo = !(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
  const sb = demo ? null : window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  let user = null, profile = null;

  // ---------- demo backend (localStorage) ----------
  const L = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('readr_' + k)) ?? d; } catch { return d; } },
    set(k, v) { localStorage.setItem('readr_' + k, JSON.stringify(v)); },
  };

  async function init() {
    if (demo) {
      if (L.get('session')) { user = { id: 'demo' }; profile = L.get('profile'); }
      return;
    }
    const { data } = await sb.auth.getSession();
    if (data.session) { user = data.session.user; await loadProfile(); }
  }

  async function loadProfile() {
    const { data, error } = await sb.from('profiles').select('*').eq('id', user.id).single();
    if (error) throw error;
    profile = data;
  }

  async function login(username, password) {
    username = username.trim().toLowerCase();
    if (demo) {
      profile = L.get('profile') || { id: 'demo', username, display_name: username, is_admin: true, start_level: 1, pinyin_mode: 'graded' };
      L.set('profile', profile); L.set('session', true); user = { id: 'demo' };
      return;
    }
    const email = username.includes('@') ? username : `${username}@${DOMAIN}`;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong username or password' : error.message);
    user = data.user; await loadProfile();
  }

  async function logout() {
    if (demo) L.set('session', false); else await sb.auth.signOut();
    user = null; profile = null;
  }

  async function changePassword(pw) {
    if (demo) return;
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) throw error;
  }

  async function updateProfile(patch) {
    Object.assign(profile, patch);
    if (demo) return L.set('profile', profile);
    const { error } = await sb.from('profiles').update(patch).eq('id', user.id);
    if (error) throw error;
  }

  // ---------- word stats ----------
  async function wordStats() {
    if (demo) return L.get('words', {});
    const out = {};
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('word_stats').select('*').range(from, from + 999);
      if (error) throw error;
      for (const r of data) out[r.word] = r;
      if (data.length < 1000) break;
    }
    return out;
  }

  async function tapWord(word, level) {
    if (demo) {
      const w = L.get('words', {});
      const r = w[word] || { word, level, taps: 0, seen: 0, seen_since_tap: 0, known: false };
      Object.assign(r, { taps: r.taps + 1, seen_since_tap: 0, known: false, last_tapped: new Date().toISOString() });
      r.first_tapped = r.first_tapped || r.last_tapped;
      w[word] = r; L.set('words', w); return;
    }
    const { error } = await sb.rpc('tap_word', { p_word: word, p_level: level });
    if (error) throw error;
  }

  async function recordSeen(words) { // words: [{w, l}]
    if (demo) {
      const w = L.get('words', {});
      for (const { w: word, l } of words) {
        const r = w[word] || { word, level: l, taps: 0, seen: 0, seen_since_tap: 0, known: false };
        r.seen++; r.seen_since_tap++; w[word] = r;
      }
      return L.set('words', w);
    }
    for (let i = 0; i < words.length; i += 500) {
      const { error } = await sb.rpc('record_seen', { p_words: words.slice(i, i + 500) });
      if (error) throw error;
    }
  }

  async function setKnown(word, known) {
    if (demo) {
      const w = L.get('words', {}); if (w[word]) { w[word].known = known; if (!known) w[word].seen_since_tap = 0; L.set('words', w); } return;
    }
    const patch = known ? { known } : { known, seen_since_tap: 0 };
    const { error } = await sb.from('word_stats').update(patch).eq('user_id', user.id).eq('word', word);
    if (error) throw error;
  }

  // ---------- reading log ----------
  async function readingLog() {
    if (demo) return L.get('log', []);
    const { data, error } = await sb.from('reading_log').select('*').order('finished_at', { ascending: false }).limit(1000);
    if (error) throw error;
    return data;
  }
  async function logReading(entry) {
    if (demo) { const l = L.get('log', []); l.unshift({ ...entry, finished_at: new Date().toISOString() }); return L.set('log', l); }
    const { error } = await sb.from('reading_log').insert({ ...entry, user_id: user.id });
    if (error) throw error;
  }

  // ---------- imported texts ----------
  async function imports() {
    if (demo) return L.get('imports', []);
    const { data, error } = await sb.from('imported_stories').select('*').order('created_at');
    if (error) throw error;
    return data;
  }
  async function addImport(s) {
    if (demo) { const l = L.get('imports', []); l.push({ ...s, id: String(Date.now()) }); return L.set('imports', l); }
    const { error } = await sb.from('imported_stories').insert({ ...s, created_by: user.id });
    if (error) throw error;
  }
  async function deleteImport(id) {
    if (demo) return L.set('imports', L.get('imports', []).filter(s => s.id !== id));
    const { error } = await sb.from('imported_stories').delete().eq('id', id);
    if (error) throw error;
  }

  // ---------- admin (edge function) ----------
  async function admin(action, payload = {}) {
    if (demo) throw new Error('User management needs Supabase. Fill in config.js first.');
    const { data, error } = await sb.functions.invoke('admin-users', { body: { action, ...payload } });
    if (error) {
      let msg = error.message;
      try { msg = (await error.context.json()).error || msg; } catch {}
      throw new Error(msg);
    }
    if (data && data.error) throw new Error(data.error);
    return data;
  }

  // Demo reset (local only)
  function resetDemo() { ['words', 'log'].forEach(k => localStorage.removeItem('readr_' + k)); }

  return {
    demo, init, login, logout, changePassword, updateProfile,
    get user() { return user; }, get profile() { return profile; },
    wordStats, tapWord, recordSeen, setKnown, readingLog, logReading,
    imports, addImport, deleteImport, admin, resetDemo,
  };
})();
