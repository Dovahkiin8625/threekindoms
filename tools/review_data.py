# 生成选图页的数据：扫 assets/ai/portraits/raw 里各批次的成品，配上武将名，写 审核/data.json
import json, os, re, sys, subprocess

FF = r'D:\Program Files\ffmpeg-master-latest-win64-gpl-shared\bin\ffmpeg.exe'
THUMBS = 300

ROOT = r'E:\project\threekindoms'
GAME = os.path.join(ROOT, 'hd2d-mvp')
RAW = os.path.join(GAME, 'assets', 'ai', 'portraits', 'raw')
OUT = os.path.join(ROOT, '审核')

BATCHES = [
    {'id': 'wm', 'prefix': 'wm_', 'label': '① 工笔重彩'},
    {'id': 'wm2', 'prefix': 'wm2_', 'label': '② 柔光贴身'},
    {'id': 'wm3', 'prefix': 'wm3_', 'label': '③ 清雅半写实'},
    {'id': 'wm4', 'prefix': 'wm4_', 'label': '④ 明艳丰润（参照 wm2 貂蝉）'},
]

# 名字：locales/zh-Hans/ui.json 的 ui.custom.b_<key>
with open(os.path.join(GAME, 'locales', 'zh-Hans', 'ui.json'), encoding='utf-8') as f:
    zh = json.load(f)
names = {k.split('ui.custom.b_', 1)[1]: v for k, v in zh.items() if k.startswith('ui.custom.b_')}

# id ↔ key：src/core/custom.js 的 BUILTIN_KEY
with open(os.path.join(GAME, 'src', 'core', 'custom.js'), encoding='utf-8') as f:
    js = f.read()
block = re.search(r'BUILTIN_KEY = \{(.*?)\};', js, re.S).group(1)
id2key = {int(a): b for a, b in re.findall(r'(\d{3}):\s*\'([a-z]+)\'', block)}
key2id = {v: k for k, v in id2key.items()}

def thumb(fn):
    """生成 300px 宽的缩略图（webp），返回相对 URL。"""
    tb = os.path.join(OUT, 'thumbs')
    os.makedirs(tb, exist_ok=True)
    name = fn.rsplit('.', 1)[0] + '.webp'
    dst = os.path.join(tb, name)
    if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(os.path.join(RAW, fn)):
        subprocess.run([FF, '-y', '-loglevel', 'error', '-i', os.path.join(RAW, fn),
                        '-vf', f'scale={THUMBS}:-2', '-c:v', 'libwebp', '-quality', '82', dst], check=True)
    return f'/thumbs/{name}'


items = []
for b in BATCHES:
    for fn in sorted(os.listdir(RAW)):
        if not fn.startswith(b['prefix']) or not fn.endswith('.png'):
            continue
        key = fn[len(b['prefix']):].split('_00001_')[0]
        if key.endswith('_b'):
            key = key[:-2]
        if key not in key2id:
            continue
        items.append({
            'file': fn, 'url': f"/assets/ai/portraits/raw/{fn}", 'thumb': thumb(fn),
            'id': key2id[key], 'key': key, 'name': names.get(key, key), 'batch': b['id'],
        })

extras = []
for art, fn in zip([901, 902, 903, 904], ['moss_f1_00001_.png', 'moss_f2_00001_.png', 'moss_f3_00001_.png', 'moss_f4_00001_.png']):
    if os.path.exists(os.path.join(RAW, fn)):
        extras.append({'art': art, 'name': f'内置 {art - 900}', 'url': f'/assets/ai/portraits/raw/{fn}', 'thumb': thumb(fn)})

data = {
    'batches': [{'id': b['id'], 'label': b['label']} for b in BATCHES],
    'items': items,
    'extras': extras,
    'current': {'extras': [e['art'] for e in extras], 'picks': {str(i): 'wm3' for i in [905]}},
}
# 游戏里现在用的是 wm3 那批
data['current']['picks'] = {str(i): 'wm3' for i in range(905, 943)}

os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'data.json'), 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=1)
print('items', len(items), 'extras', len(extras))
