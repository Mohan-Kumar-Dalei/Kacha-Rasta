"""Joins each weapon's pictures: one colour, one bump, one roughness/metal sheet."""
import json, sys, os
from PIL import Image
for j in json.load(open(sys.argv[1] + '/jobs.json')):
    for k, size, q in (('c', 1024, 84), ('n', 512, 88), ('r', 512, 82)):
        s = size if len(j[k]) == 1 else size * 3 // 4; S = Image.new('RGB', (s * len(j[k]), s))
        for i, f in enumerate(j[k]): S.paste(Image.open(f).convert('RGB').resize((s, s), Image.LANCZOS), (i * s, 0))
        S.save(f"public/guns/{j['id']}_{k}.webp", quality=q, method=6)
print(sum(os.path.getsize('public/guns/' + f) for f in os.listdir('public/guns')) // 1024, 'KB in public/guns')
