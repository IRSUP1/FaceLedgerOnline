# Product camera (FaceLedger Online 1.8.0)

Sell a packaged product without its barcode: point the phone at the pack, the app proposes the product,
one tap puts it on the bill.

## What the shopkeeper sees

- **New sale → Camera** (next to Scan). Hold the pack inside the square. After 1–3 pictures:
  - *"Is it this one? Tap to add."* – one big button with the name and price (and the next-closest products under it), or
  - *"Which one is it?"* – the three closest products, or
  - *"The camera does not know this product yet."*
  - Always there: **Another product** (search the shop's products, or add a new one with a price right
    there) and **Try again**.
- Nothing is ever added without a tap.
- **The camera learns the shop's own products.** There are two ways, and both can be mixed:
  - *While selling:* the first time, choose the product under "Another product". The look is remembered.
    Every later correction is remembered too.
  - *Products → a product → Show to camera:* take 3–5 looks (front, back, tilted, further away). Needs a
    plan with Products (Standard, Pro).
- **Forget** in the product editor makes the camera forget that product.

## How it works

1. `producteye.js` runs a small picture network (`offline/models/product-net.bin`, 6 MB, inside the app
   file) in a background worker. A 224 px picture of the square goes in, 192 numbers (the "feature") come out.
   It uses the processor (WebAssembly), or the graphics chip when the processor is slow and the chip is
   quicker. At start the engine must reproduce a known answer for a test picture; an engine that does not is not used.
2. `shared/productmatch.js` compares the feature with the looks of every product and decides *sure* /
   *choose* / *none*.
3. A **look** is the feature stored as 256 letters. Up to 12 per product, in the product's `looks` column
   in the shop database on the phone. A look cannot be turned back into a picture.

**Nothing leaves the phone.** No picture, feature, look or product name is sent anywhere; the licence
check-in still sends `"changes": []` (tested in `desktop/test/productcam.test.js` and
`offline/test/productcam.js`). Looks are in the shop's backup file like the rest of the shop data.

## How good it is

Measured with the app's own matcher on the GroceryStoreDataset "Packages": 1,745 photos of 31 juice,
milk and yoghurt cartons held by hand in a shop. This is close to the hardest case: most of the cartons
are siblings of one brand that differ in a flavour picture or a word.

A shop of 15 of these products, the camera's prior learned from the *other* products only:

| Looks per product | First proposal right | Right one among the three shown |
| --- | --- | --- |
| 3 | 86% | 98% |
| 5 | 89% | 99% |
| 8 | 91% | 99% |

- When the app says *"Is it this one?"* (a little under half of the scans) it was right 99 times in 100.
- 8 in 10 mistakes are a sibling of the right product (same brand, other flavour or size).
- With 5 products instead of 15: 95% / 99.7% with 3 looks.

What it cannot do, and what the app does about it:

- **Same pack, different size or flavour** (250 g / 500 g of one brand) look almost the same. They are
  offered together; the person picks by name and price.
- **A product the camera was never shown** resembles something. In the measurement the app was "sure"
  about a wrong product for about 1 in 9 of those. The name, picture and price are on the button, and
  "Another product" teaches the right one in one step.
- **Loose goods** (rice, lentils, eggs by weight) have no pack to recognise. Use search or the product buttons.
- Speed depends on the phone: about 0.3 s per picture on a mid-range processor, more on old phones
  (the app then decides after one picture instead of three).

These numbers are from photos, not from a trial in a shop in Bangladesh. Local packs, lighting and phone
cameras differ; the first weeks in real shops are the real test.
