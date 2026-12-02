"""Reference implementation (numpy) of exactly what the app computes from product-net.bin."""
import json, struct
import numpy as np

def read(path):
    raw = open(path, 'rb').read(); n = struct.unpack('<I', raw[:4])[0]
    h = json.loads(raw[4:4 + n]); base = 4 + n; t = {}
    for e in h['tensors']:
        a = np.frombuffer(raw, dtype=np.int8 if e['type'] == 'i8' else np.float32, count=int(np.prod(e['shape'])), offset=base + e['offset']).reshape(e['shape'])
        t[e['name']] = a
    for k in [k for k in t if k.endswith('.scale')]:
        w = k[:-6]; t[w] = t[w].astype(np.float32) * t[k][None, :]; del t[k]
    return h, t

def erf(x):  # Abramowitz & Stegun 7.1.26 (max error 1.5e-7): only + * / exp, so it runs on every backend
    s = np.sign(x); a = np.abs(x); u = 1.0 / (1.0 + 0.3275911 * a)
    y = 1.0 - (((((1.061405429 * u - 1.453152027) * u) + 1.421413741) * u - 0.284496736) * u + 0.254829592) * u * np.exp(-a * a)
    return s * y
def gelu(x): return 0.5 * x * (1.0 + erf(x * 0.7071067811865476))
def ln(x, w, b): 
    mu = x.mean(-1, keepdims=True); v = ((x - mu) ** 2).mean(-1, keepdims=True)
    return (x - mu) / np.sqrt(v + 1e-6) * w + b

def embed(h, t, img):
    """img: float32 [224, 224, 3] in 0..255 (RGB). Returns the 192-number feature (CLS after the last norm)."""
    x = (img / 255.0 - 0.5) / 0.5
    p = x.reshape(14, 16, 14, 16, 3).transpose(0, 2, 4, 1, 3).reshape(196, 768)  # each patch flattened in (c, y, x) order
    tok = p @ t['patch.weight'] + t['patch.bias']
    x = np.concatenate([t['cls'][None], tok], 0) + t['pos']
    for b in range(h['depth']):
        y = ln(x, t[f'b{b}.norm1.weight'], t[f'b{b}.norm1.bias'])
        qkv = (y @ t[f'b{b}.attn.qkv.weight'] + t[f'b{b}.attn.qkv.bias']).reshape(197, 3, h['heads'], -1).transpose(1, 2, 0, 3)
        q, k, v = qkv[0], qkv[1], qkv[2]
        a = q @ k.transpose(0, 2, 1) * (q.shape[-1] ** -0.5)
        a = np.exp(a - a.max(-1, keepdims=True)); a /= a.sum(-1, keepdims=True)
        y = (a @ v).transpose(1, 0, 2).reshape(197, -1)
        x = x + y @ t[f'b{b}.attn.proj.weight'] + t[f'b{b}.attn.proj.bias']
        y = ln(x, t[f'b{b}.norm2.weight'], t[f'b{b}.norm2.bias'])
        y = gelu(y @ t[f'b{b}.mlp.fc1.weight'] + t[f'b{b}.mlp.fc1.bias'])
        x = x + y @ t[f'b{b}.mlp.fc2.weight'] + t[f'b{b}.mlp.fc2.bias']
    return ln(x[0], t['norm.weight'], t['norm.bias']).astype(np.float32)
