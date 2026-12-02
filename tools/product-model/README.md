# Tools for the product camera's network

Not part of the app build: these made `offline/models/product-net.bin` and measured how good it is.
They need Python with `numpy`, `onnx`, `Pillow`.

| File | What it does |
| --- | --- |
| `export_vit.py` | ONNX ViT-Tiny + photo features -> `product-net.bin` (8-bit weights, prior, self-test) |
| `pnet.py` | The reference: reads the file and computes a feature exactly as the app does |
| `features.py` | Features of a folder of photos (one folder per product) |
| `readnet.js` | Reads the file in Node (used by the tests) |
| `evaluate.js` | Runs the app's own matcher on features of real photos and prints the accuracy |

```
python3 features.py PHOTOS ../../offline/models/product-net.bin features.npz
python3 export_vit.py vit_tiny_patch16_224_in21k.onnx features.npz ../../offline/models/product-net.bin
node evaluate.js feat.f32 meta.json
```
