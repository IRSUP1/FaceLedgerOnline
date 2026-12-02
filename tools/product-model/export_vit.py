"""
Export the ViT-Tiny/16 (ImageNet-21k, augreg) image backbone to a compact weight file for the app.

  python3 export_vit.py vit_tiny_patch16_224_in21k.onnx features.npz ../../offline/models/product-net.bin

features.npz (made by features.py from photos of packaged goods sorted in one folder per product) gives the
"prior": the average feature and how much the feature of ONE product normally varies between photos. The
app uses it to tell real differences between products from differences between two photos of one product.

The classifier head is dropped (the app uses the 192-number feature under it). Weight matrices are
stored as 8-bit integers with one scale per output channel; everything else (biases, norms, position
table) as 32-bit floats. File layout: uint32 header length, JSON header, then the raw tensors.
"""
import json, struct, sys
import numpy as np, onnx
from onnx import numpy_helper as nh

def load(path):
    m = onnx.load(path)
    init = {i.name: nh.to_array(i) for i in m.graph.initializer}
    W = {}
    for n in m.graph.node:  # weight matrices of MatMul nodes have generated names: name them by where they are used
        if n.op_type == 'MatMul' and n.input[1] in init:
            out = n.output[0]  # e.g. /blocks/blocks.3/attn/qkv/MatMul_output_0
            parts = [p for p in out.split('/') if p and p != 'blocks']
            W['.'.join(parts[:-1]) + '.weight'] = init[n.input[1]]  # stored [in, out]: y = x @ W + b
    t = {}
    t['patch.weight'] = init['patch_embed.proj.weight'].reshape(192, -1).T.copy()  # [3*16*16, 192]; patch pixels in (c, y, x) order
    t['patch.bias'] = init['patch_embed.proj.bias']
    t['cls'] = init['cls_token'].reshape(192); t['pos'] = init['pos_embed'].reshape(197, 192)
    for b in range(12):
        for k in ('norm1.weight', 'norm1.bias', 'attn.qkv.bias', 'attn.proj.bias', 'norm2.weight', 'norm2.bias', 'mlp.fc1.bias', 'mlp.fc2.bias'):
            t[f'b{b}.{k}'] = init[f'blocks.{b}.{k}']
        for k in ('attn.qkv', 'attn.proj', 'mlp.fc1', 'mlp.fc2'):
            t[f'b{b}.{k}.weight'] = W[f'blocks.{b}.{k}.weight']
    t['norm.weight'] = init['norm.weight']; t['norm.bias'] = init['norm.bias']
    return t

def quantize(w):
    """[in, out] float matrix -> int8 with one scale per output column."""
    scale = np.abs(w).max(axis=0) / 127.0
    scale[scale == 0] = 1.0
    q = np.clip(np.rint(w / scale), -127, 127).astype(np.int8)
    return q, scale.astype(np.float32)

def prior(npz, lam=0.3):
    v = np.load(npz, allow_pickle=True); F = v['pooled'].astype(np.float64); lab = v['cls']
    if 'kind' in v: keep = v['kind'] == 'Packages'; F, lab = F[keep], lab[keep]
    mu = F.mean(0); X = F - mu; X /= np.linalg.norm(X, axis=1, keepdims=True)
    u, idx = np.unique(lab, return_inverse=True); R = X - np.stack([X[idx == i].mean(0) for i in range(len(u))])[idx]
    S = R.T @ R / (len(X) - len(u)); S = (1 - lam) * S + lam * np.trace(S) / len(S) * np.eye(len(S))
    w, V = np.linalg.eigh(S)
    return mu.astype(np.float32), ((V / np.sqrt(w)) @ V.T).astype(np.float32), len(X), len(u)

def selftest_image():
    y, x, c = np.meshgrid(np.arange(224), np.arange(224), np.arange(3), indexing='ij')
    return ((x * 3 + y * 5 + c * 40 + (x * y) % 97) % 256).astype(np.float32)

def pack(t, out, extra=None):
    header = {'model': 'vit_tiny_patch16_224.augreg_in21k', 'version': 1, 'dim': 192, 'depth': 12, 'heads': 3, 'patch': 16, 'size': 224,
              'mean': [0.5, 0.5, 0.5], 'std': [0.5, 0.5, 0.5], 'tensors': []}
    blobs = []; off = 0
    def add(name, arr, kind):
        nonlocal off
        raw = arr.tobytes(); pad = (-len(raw)) % 4
        header['tensors'].append({'name': name, 'shape': list(arr.shape), 'type': kind, 'offset': off, 'bytes': len(raw)})
        blobs.append(raw + b'\0' * pad); off += len(raw) + pad
    for name, a in t.items():
        if name.endswith('.weight') and a.ndim == 2 and not name.startswith('prior.'):
            q, s = quantize(a.astype(np.float32)); add(name, q, 'i8'); add(name + '.scale', s, 'f32')
        else:
            add(name, a.astype(np.float32), 'f32')
    header.update(extra or {})
    h = json.dumps(header, separators=(',', ':')).encode(); h += b' ' * ((-len(h)) % 4)
    with open(out, 'wb') as f:
        f.write(struct.pack('<I', len(h))); f.write(h)
        for b in blobs: f.write(b)
    return off + len(h) + 4

if __name__ == '__main__':
    import os, tempfile; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import pnet
    t = load(sys.argv[1]); mu, white, n_img, n_cls = prior(sys.argv[2])
    t['prior.mean'] = mu; t['prior.white'] = white[None]  # [1,192,192]: kept as floats (not a layer weight)
    tmp = os.path.join(tempfile.mkdtemp(), 'net.bin'); pack(t, tmp)
    h, tt = pnet.read(tmp)   # the check the app runs at start: this picture must give this feature
    ref = pnet.embed(h, tt, selftest_image())
    n = pack(t, sys.argv[3], {'selftest': [round(float(x), 5) for x in ref], 'prior': {'images': n_img, 'products': n_cls, 'shrink': 0.3}})
    print('wrote', sys.argv[3], n, 'bytes;', sum(a.size for a in t.values()), 'parameters')
