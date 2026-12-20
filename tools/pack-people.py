"""Shrinks the people's textures for the game: python tools/pack-people.py <folder>"""
import glob, os, re, sys
from PIL import Image
for d in sorted(glob.glob(sys.argv[1] + '/*/')):
    who = os.path.basename(os.path.normpath(d)).lower(); done = {}
    for f in glob.glob(d + '*.tga'):
        m = re.match(r'[mf]\d+_(\w+)_(color|normal)', os.path.basename(f)); part, kind = m.groups(); im = Image.open(f)
        size = {('body', 'color'): 1024, ('head', 'color'): 1024, ('body', 'normal'): 1024}.get((part, kind), 512)
        im = im.convert('RGB'); im.thumbnail((size, size), Image.LANCZOS); out = f'public/people/who/{who}_{part}{"_n" if kind == "normal" else ""}.jpg'; im.save(out, quality=84 if kind == 'color' else 80, optimize=True); done[part + kind[0]] = os.path.getsize(out) // 1024
    print(who, done, sum(done.values()), 'KB')
