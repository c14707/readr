// Learning logic: which words are being learned, the reader's level, and which stories to suggest.
const Progress = (() => {
  const LEARNED_AFTER = 5;      // read in 5 stories without tapping it → counts as learned
  const MIN_SAMPLE = 80;        // distinct words of a level met before we judge that level (several stories)
  const PASS_RATE = 0.08;       // ≤ 8% of seen words still unknown → level passed

  // 'learning' | 'learned' | 'known' | 'seen'
  function status(r) {
    if (!r) return 'new';
    if (r.known) return 'known';
    if (r.taps > 0) return r.seen_since_tap >= LEARNED_AFTER ? 'learned' : 'learning';
    return 'seen';
  }
  const isLearning = r => status(r) === 'learning';

  // Level the user should read at (1..7, 7 = HSK 7–9), plus per-level detail
  function estimate(stats, startLevel) {
    const per = {};
    for (let l = 1; l <= 7; l++) per[l] = { seen: 0, unknown: 0 };
    for (const w in stats) {
      const r = stats[w]; if (!r.level || !per[r.level]) continue;
      if (r.seen > 0 || r.taps > 0) { per[r.level].seen++; if (isLearning(r)) per[r.level].unknown++; }
    }
    for (let l = 1; l <= 7; l++) per[l].rate = per[l].seen ? per[l].unknown / per[l].seen : null;
    let reading = 7, basis = 'data';
    for (let l = 1; l <= 7; l++) {
      const p = per[l];
      if (p.seen < MIN_SAMPLE) {
        if (l < startLevel) continue;            // trust the starting level until we have data
        reading = l; basis = l === startLevel ? 'start' : 'data'; break;
      }
      if (p.rate > PASS_RATE) { reading = l; break; }
    }
    return { reading, known: reading - 1, per, basis };
  }

  // Score stories for "read next". storyWords: Map(word → level)
  function recommend(stories, stats, log, readingLevel, n = 6) {
    const lastRead = {}, timesRead = {};
    for (const e of log) {
      timesRead[e.story_id] = (timesRead[e.story_id] || 0) + 1;
      const t = new Date(e.finished_at).getTime();
      if (!lastRead[e.story_id] || t > lastRead[e.story_id]) lastRead[e.story_id] = t;
    }
    const now = Date.now();
    const scored = stories.map(s => {
      const learning = [];
      for (const [w] of s.words) if (isLearning(stats[w])) learning.push(w);
      let score = 0;
      for (const w of learning) score += 1 + Math.min(stats[w].taps, 5) * 0.5;
      const dist = s.level - readingLevel;
      if (dist > 1 || dist < -2) return null;
      score -= Math.abs(dist) * (dist > 0 ? 4 : 2);
      if (!timesRead[s.id]) score += 4;
      const days = lastRead[s.id] ? (now - lastRead[s.id]) / 864e5 : 99;
      if (days < 2) score -= 10; else if (days < 7) score -= 3;
      return { story: s, score, learning, read: timesRead[s.id] || 0 };
    }).filter(Boolean);
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, n);
  }

  return { status, isLearning, estimate, recommend, LEARNED_AFTER };
})();
