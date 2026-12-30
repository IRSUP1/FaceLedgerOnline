# FaceLedger logo set

b112: the amber logo (`logo_final.png` is the picture it was drawn from; every file here is made from the SVGs in `svg/`).

- `png/playstore_512.png` — the Play Store icon (uploaded to Google Play by hand; **not** in the APK).
- Android launcher icons live in `mobile/android/app/src/main/res/mipmap-*` (adaptive, with a monochrome layer
  for Android 13 themed icons). The splash uses `ic_launcher_foreground` on navy `#1E3A5F`.
- In the app (copied by `offline/build.js`):
  - `webp/lockup_{bn,en}_{light,dark}.webp` — (b135: lossless copies of `png/lockup_*.png`, the same pixels at under half the size) activation / owner setup and About (by language and theme)
  - `svg/icon_primary.svg` — the small logo (header)
  - `svg/icon_mono_black.svg` — printed receipts
