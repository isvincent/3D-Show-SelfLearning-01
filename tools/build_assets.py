# 產生展覽館用的縮圖 (thumbs, 牆面用) 與中解析度圖 (mid, 中央全息螢幕用)，並輸出 js/data.js 作品清單
# 用法：python tools/build_assets.py
import os, json, re, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'images')
OUT = {'thumbs': 512, 'mid': 1280}
for d in OUT: os.makedirs(os.path.join(ROOT, 'assets', d), exist_ok=True)

items = []
files = sorted(f for f in os.listdir(SRC) if f.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')))
for i, f in enumerate(files):
    key = 'w%03d' % (i + 1)
    im = Image.open(os.path.join(SRC, f))
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA')
        bg = Image.new('RGB', im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        im = bg
    else:
        im = im.convert('RGB')
    w, h = im.size
    for d, H in OUT.items():
        dst = os.path.join(ROOT, 'assets', d, key + '.jpg')
        s = min(1.0, H / h)
        im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS).save(dst, 'JPEG', quality=86, optimize=True)
    items.append({'key': key, 'file': f, 'w': w, 'h': h})

with open(os.path.join(ROOT, 'js', 'data.js'), 'w', encoding='utf-8') as fp:
    fp.write('// 由 tools/build_assets.py 自動產生，請勿手動修改\n')
    fp.write('export const RAW_WORKS = ' + json.dumps(items, ensure_ascii=False, indent=1) + ';\n')
sys.stdout.reconfigure(encoding='utf-8')
print('done', len(items))
