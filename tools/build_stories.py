"""Convert stories_src.txt → data/stories.json and report vocabulary level coverage (same segmentation as the app)."""
import json, re, sys
src, dictp, out = sys.argv[1:4]
D = json.load(open(dictp, encoding='utf-8')); W = D['w']
maxlen = 8
HAN = re.compile(r'[㐀-鿿]')
def fmm(t):
    i = 0; res = []
    while i < len(t):
        L = min(maxlen, len(t) - i)
        while L > 1 and t[i:i+L] not in W: L -= 1
        res.append(t[i:i+L]); i += L
    return res
def bmm(t):
    j = len(t); res = []
    while j > 0:
        L = min(maxlen, j)
        while L > 1 and t[j-L:j] not in W: L -= 1
        res.insert(0, t[j-L:j]); j -= L
    return res
def run(t):
    f, b = fmm(t), bmm(t)
    sf = sum(len(x) == 1 for x in f); sb = sum(len(x) == 1 for x in b)
    return f if (len(f), sf) < (len(b), sb) else b
def seg(t):
    return [w for r in re.findall(r'[\u3400-\u9fff]+', t) for w in run(r)]
stories = []
for block in open(src, encoding='utf-8').read().split('=== ')[1:]:
    head, *lines = block.strip().split('\n')
    sid, lvl, title = [x.strip() for x in head.split('|')]
    en = lines[0][3:].strip(); body = '\n'.join(l for l in lines[1:] if l.strip())
    stories.append({'id': sid, 'level': int(lvl), 'title': title, 'en': en, 'body': body})
for s in stories:
    ws = seg(s['title'] + s['body']); lv = s['level']
    tok_ok = sum(1 for w in ws if W.get(w) and 0 < W[w][2] <= lv)
    above = sorted({w for w in ws if not (W.get(w) and 0 < W[w][2] <= lv)})
    print(f"{s['id']} L{lv} {len(ws)} tokens, {tok_ok/len(ws):.0%} in-level | above: {' '.join(above)}")
json.dump(stories, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
