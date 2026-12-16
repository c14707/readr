"""Build data/dict.json from the complete-hsk-vocabulary list (MIT) + pypinyin char readings."""
import json, sys
from pypinyin import pinyin, Style
src, out = sys.argv[1], sys.argv[2]
words = {}
for e in json.load(open(src, encoding='utf-8')):
    levels = [int(l[1:]) for l in e['l'] if l.startswith('n')]
    lvl = min(levels) if levels else 0  # 0 = not in HSK 3.0 list
    f = e['f'][0]
    py = f['i']['y']
    mean = '; '.join(f['m'][:3])
    w = e['s']
    if w in words and (words[w][2] or 99) <= (lvl or 99):
        continue
    words[w] = [py, mean, lvl]
chars = {}
for cp in range(0x4E00, 0x9FA6):
    ch = chr(cp)
    try: ch.encode('gb2312')
    except UnicodeEncodeError: continue
    if ch in words: continue
    chars[ch] = pinyin(ch, style=Style.TONE)[0][0]
json.dump({'w': words, 'c': chars}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(words), 'words', len(chars), 'chars')

# Names used in the stories (level 0 = not HSK vocabulary)
NAMES = {
  '小明': ('Xiǎo Míng', 'Xiaoming (name)'), '小白': ('Xiǎo Bái', 'Xiaobai (the cat\'s name; "little white")'),
  '小雨': ('Xiǎo Yǔ', 'Xiaoyu (name); light rain'), '李月': ('Lǐ Yuè', 'Li Yue (name)'), '王老师': ('Wáng lǎoshī', 'Teacher Wang'),
  '艾米': ('Ài mǐ', 'Amy (name)'), '张强': ('Zhāng Qiáng', 'Zhang Qiang (name)'), '陈阿姨': ('Chén āyí', 'Auntie Chen'),
  '林师傅': ('Lín shīfu', 'Master Lin'), '刘哥': ('Liú gē', 'Brother Liu'), '王爷爷': ('Wáng yéye', 'Grandpa Wang'),
  '承思': ('Chéng Sī', 'Chengsi (name)'), '思齐': ('Sī Qí', 'Siqi (name, from the Book of Songs)'), '齐齐': ('Qí qí', 'Qiqi (nickname)'),
  '子涵': ('Zǐ Hán', 'Zihan (name)'), '浩然': ('Hào Rán', 'Haoran (name)'), '爱迪生': ('Ài dí shēng', 'Edison'),
  '阿尔茨海默病': ('Ā ěr cí hǎi mò bìng', "Alzheimer's disease"),
}
d = json.load(open(out, encoding='utf-8'))
for k, (py, m) in NAMES.items():
    d['w'].setdefault(k, [py, m, 0])
json.dump(d, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
