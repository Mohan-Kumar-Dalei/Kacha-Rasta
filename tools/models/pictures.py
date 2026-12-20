"""Puts the houses' pictures side by side: python tools/models/pictures.py <folder for loose pictures>
With --raw it only writes small plain copies, for tools/models/homes.mjs to paint the far houses with."""
import json, sys, os
from PIL import Image, ImageDraw, ImageFont
D = sys.argv[1]; L = json.load(open(D + '/layers.json'))
# our own shop boards, in place of the real names and other writing on the model's
BOARDS = [((0, 0, 242, 78), 'SUNRISE STORE', 'rice, oil, soap', '#e8c32c', '#b3261c'), ((0, 80, 242, 190), 'FRESH JUICE', 'mango, orange, sugar cane', '#d9dde0', '#c2412d'), ((0, 192, 242, 272), 'OLD QUARTER TAILOR', 'stitching while you wait', '#b9862a', '#3a1208'), ((0, 274, 242, 304), 'ROOMS TO RENT', '', '#e6e0d0', '#1c3f78'), ((0, 306, 242, 476), 'DANGER', 'high voltage', '#e9e6df', '#b3261c'), ((0, 480, 242, 608), 'TEA STALL', 'open all day', '#c9ced2', '#7a1f1a'),
  ((244, 0, 544, 64), 'SUPER STORE', 'cash and carry', '#e9e6df', '#b3261c'), ((244, 66, 544, 154), 'SPICE MARKET', 'fresh every morning', '#d9651e', '#fff4da'), ((244, 156, 544, 230), 'MOBILE REPAIR', 'screens and batteries', '#5a2a78', '#ffffff'), ((244, 232, 544, 298), 'SWEET SHOP', 'made today', '#e79ac0', '#5a1238'), ((244, 300, 550, 376), 'SWEETS AND SNACKS', 'eat here or take away', '#e9e2d0', '#1c4f9b'), ((246, 380, 406, 506), 'NO PARKING', 'keep the lane clear', '#1b2a5c', '#ffd94d'), ((406, 380, 552, 506), 'CYCLE HIRE', 'by the hour', '#1b2a5c', '#ffffff'), ((244, 510, 548, 640), 'COMMUNITY HALL', 'meetings on Sunday', '#d9c78a', '#1c3f78'),
  ((552, 0, 696, 258), 'BARBER', 'shave and haircut', '#e9e2d0', '#1b2a5c'), ((552, 262, 768, 516), 'CIRCUS', 'in town this week', '#c2412d', '#ffe14d'), ((552, 520, 768, 586), 'LOST DOG', 'brown, answers to Moti', '#eeeae0', '#222222'), ((552, 588, 768, 668), 'WANTED: DRIVERS', 'ask at the job centre', '#e9e6df', '#b3261c'), ((0, 668, 366, 746), 'HOT BREAD KITCHEN', 'open till late', '#a8201a', '#ffe14d'), ((372, 668, 768, 746), 'CLOTH HOUSE', 'cotton by the metre', '#eeeae0', '#14315f')]
def font(s):
    for f in ('C:/Windows/Fonts/bahnschrift.ttf', 'C:/Windows/Fonts/arialbd.ttf', 'DejaVuSans-Bold.ttf'):
        try: return ImageFont.truetype(f, s)
        except OSError: pass
    return ImageFont.load_default()
def line(d, t, box, col, big):
    x0, y0, x1, y1 = box; s = int(min(y1 - y0, big))
    while s > 8 and d.textlength(t, font=font(s)) > (x1 - x0) * 0.92: s -= 1
    d.text(((x0 + x1) / 2, (y0 + y1) / 2), t, fill=col, font=font(s), anchor='mm')
def fix(name, im):
    if name not in ('Board', 'Signs'): return im
    k = 2; im = im.convert('RGB').transpose(Image.FLIP_TOP_BOTTOM).resize((768 * k, 768 * k), Image.LANCZOS); dirt = im.convert('L').resize((96, 96)).resize(im.size); d = ImageDraw.Draw(im)
    if name == 'Board':
        for (x0, y0, x1, y1), t, sub, bg, ink in BOARDS:
            q = [x0 * k, y0 * k, x1 * k - 1, y1 * k - 1]; d.rectangle(q, fill=bg); d.rectangle([q[0] + 6, q[1] + 6, q[2] - 6, q[3] - 6], outline=ink, width=4); h = q[3] - q[1]; words = t.split() if h > (q[2] - q[0]) * 0.8 else [t]
            for i, w in enumerate(words): line(d, w, (q[0], q[1] + h * 0.1 + h * 0.55 * i / len(words), q[2], q[1] + h * 0.1 + h * 0.55 * (i + 1) / len(words)), ink, 130)
            if sub: line(d, sub, (q[0], q[1] + h * 0.68, q[2], q[3] - h * 0.08), ink, 44)
        im = Image.blend(im, Image.merge('RGB', [dirt] * 3), 0.1)
    else:
        d.rectangle([1330, 590, 1500, 780], fill='#2f6a1c') if False else None; d.polygon([((x) * k, y * k) for x, y in ((540, 270), (740, 270), (750, 340), (738, 412), (540, 412), (528, 340))], fill='#3f7a1e'); line(d, 'OLD QUARTER', (532 * k, 310 * k, 746 * k, 370 * k), '#101a0a', 70); d.rectangle([226 * k, 494 * k, 264 * k, 592 * k], fill='#a9a9a7')
    return im.transpose(Image.FLIP_TOP_BOTTOM)
for k, size, q in (('a', 1024, 80), ('b', 512, 80), ('c', 512, 82), ('d', 1024, 84), ('e', 512, 82)):
    if not L.get(k): continue
    P = [Image.frombytes('RGBA', (512, 512), open(f"{D}/far{i}.raw", 'rb').read()) if k in 'ce' else fix(l['name'], Image.open(l['f'])) for i, l in enumerate(L[k])]
    if '--raw' in sys.argv:
        for l, im in zip(L[k], P): open(l['f'] + '.raw', 'wb').write(im.convert('RGBA').resize((128, 128), Image.BOX).tobytes())
        continue
    n = len(P); cols = 4; rows = -(-n // cols); S = Image.new('RGBA', (cols * size, rows * size), (128, 128, 128, 255))
    for i, im in enumerate(P): S.paste(im.convert('RGBA').resize((size, size), Image.LANCZOS), ((i % cols) * size, (i // cols) * size))
    f = f'public/homes/{k}.webp'; has = any(im.mode == 'RGBA' for im in P) and k in 'ab'; (S if has else S.convert('RGB')).save(f, quality=q, method=6); print(k, n, S.size, os.path.getsize(f) // 1024, 'KB')
