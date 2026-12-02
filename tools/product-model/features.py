"""
Features of a folder of product photos, computed exactly as the app does (pnet.py + product-net.bin).

  python3 features.py PHOTOS net.bin features.npz

PHOTOS holds one folder per product (any depth); the folder a photo sits in is its product. The middle 60%
of each photo is used, like the square guide in the app's camera.
"""
import sys, os, glob
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pnet

if __name__ == '__main__':
    root, net, out = sys.argv[1:4]
    h, t = pnet.read(net)
    paths = sorted(p for p in glob.glob(os.path.join(root, '**', '*'), recursive=True) if p.lower().endswith(('.jpg', '.jpeg', '.png')))
    F = np.zeros((len(paths), h['dim']), np.float32)
    for i, p in enumerate(paths):
        im = Image.open(p).convert('RGB'); w, hh = im.size; s = int(min(w, hh) * 0.6); l, tp = (w - s) // 2, (hh - s) // 2
        F[i] = pnet.embed(h, t, np.asarray(im.crop((l, tp, l + s, tp + s)).resize((224, 224), Image.BILINEAR), np.float32))
    np.savez_compressed(out, path=np.array(paths), cls=np.array([os.path.basename(os.path.dirname(p)) for p in paths]), pooled=F)
    print(len(paths), 'photos,', len(set(os.path.dirname(p) for p in paths)), 'products')
