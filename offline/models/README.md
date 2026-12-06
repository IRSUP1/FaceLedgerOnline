# product-net.bin

The picture network of the product camera (tells packaged goods apart without a barcode). It ships as a
file of the app (`assets/models/product-net.bin`, read the first time the product camera is used) and
runs on the phone; see `docs/PRODUCT-CAMERA.md`.

- **Network:** ViT-Tiny/16, 224 px, ImageNet-21k weights (`vit_tiny_patch16_224.augreg_in21k`, from the
  "How to train your ViT?" checkpoints by Google Research, as published in `timm` and the ONNX model zoo).
  Licence: Apache-2.0. The 21,843-class output layer is removed; the app uses the 192 numbers under it.
- **Size:** 5.5 million numbers. Weight matrices are stored as 8-bit with one scale per column (the feature
  stays within 0.999 cosine of the full-precision network), the rest as 32-bit floats: 6.0 MB.
- **Prior:** `prior.mean` and `prior.white` (192 and 192 × 192 numbers) say how the feature of one product
  normally varies between photos. They were measured on 1,745 in-shop photos of 31 cartons from the
  GroceryStoreDataset (Klasson et al., MIT licence). Only these statistics are in the file, no photo.
- **Self-test:** the header holds the feature of a fixed test picture. The app computes it at start and
  refuses an engine that gives another answer.

Made by `tools/product-model/export_vit.py` (file layout described there). `tools/product-model/pnet.py`
is the reference for exactly what the app computes.
