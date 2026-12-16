// Dictionary + word segmentation. Dictionary data: complete-hsk-vocabulary (MIT) and pypinyin readings.
const Text = (() => {
  let W = null, C = null, maxLen = 1;
  const HAN = /[㐀-鿿豈-﫿]/;

  async function load() {
    if (W) return;
    const res = await fetch('data/dict.json');
    const d = await res.json();
    W = d.w; C = d.c;
    for (const k in W) if (k.length > maxLen) maxLen = k.length;
    maxLen = Math.min(maxLen, 8);
  }

  // Look a word up: {word, pinyin, meaning, level}. level 0 = not on the HSK list.
  function lookup(word) {
    const e = W[word];
    if (e) return { word, pinyin: e[0], meaning: e[1], level: e[2] };
    // Unknown multi-char string: build pinyin from characters
    const py = [...word].map(ch => (W[ch] ? W[ch][0] : C[ch]) || '').join(' ');
    return { word, pinyin: py, meaning: '', level: 0 };
  }

  // Bidirectional maximum matching on the dictionary for one run of Chinese characters
  function fmm(t) {
    const r = []; let i = 0;
    while (i < t.length) { let L = Math.min(maxLen, t.length - i); while (L > 1 && !W[t.substr(i, L)]) L--; r.push(t.substr(i, L)); i += L; }
    return r;
  }
  function bmm(t) {
    const r = []; let j = t.length;
    while (j > 0) { let L = Math.min(maxLen, j); while (L > 1 && !W[t.slice(j - L, j)]) L--; r.unshift(t.slice(j - L, j)); j -= L; }
    return r;
  }
  function runSeg(t) {
    const f = fmm(t), b = bmm(t);
    const sf = f.filter(x => x.length === 1).length, sb = b.filter(x => x.length === 1).length;
    return (f.length < b.length || (f.length === b.length && sf < sb)) ? f : b;
  }

  // Split text into tokens: {t: text, han: bool}
  function segment(text) {
    const out = [];
    for (const part of text.split(/([\u3400-\u9fff\uf900-\ufaff]+)/)) {
      if (!part) continue;
      if (HAN.test(part[0])) for (const w of runSeg(part)) out.push({ t: w, han: true });
      else out.push({ t: part, han: false });
    }
    return out;
  }

  // Distinct Chinese words in a text, with their levels
  function wordsOf(text) {
    const m = new Map();
    for (const tok of segment(text)) if (tok.han && !m.has(tok.t)) m.set(tok.t, lookup(tok.t).level);
    return m;
  }

  // Split pinyin into syllables matching the characters (for per-character ruby). Null if it doesn't line up.
  function syllables(word, pinyin) {
    const parts = pinyin.trim().split(/\s+/);
    return parts.length === [...word].length ? parts : null;
  }

  const levelName = l => l === 0 ? 'Not in HSK' : l >= 7 ? 'HSK 7–9' : 'HSK ' + l;
  const levelShort = l => l >= 7 ? '7–9' : String(l);

  return { load, lookup, segment, wordsOf, syllables, levelName, levelShort, HAN };
})();
