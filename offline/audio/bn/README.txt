FaceLedger — Bangla clips that read amounts aloud (b069, b070)

Drop the recordings in THIS folder (offline/audio/bn/). The build copies whatever is here into the app
(assets/public/audio/bn/) and lists it in FL_ASSETS.voiceBn by itself — nothing else to change.
The app reads a sentence from clips only when every clip that sentence needs is here; otherwise it uses the
phone's own Bangla voice if one is installed, or stays silent. The build prints which clips are missing.

Format:   mono, Opus in .ogg (best: about 2–5 KB each, 24–32 kbps, 48 kHz or 16 kHz).
          .opus / .webm / .m4a / .mp3 / .wav also work (one format for all is best).
Length:   only the word — about 0.3–0.8 s each; no silence before or after (trim it: the app adds its own
          short gaps between clips and a pause between the two sentences).
Loudness: one speaker, one room, one microphone distance, same speed for all; normalise every clip to the
          same level (about −16 LUFS, peaks no higher than −1 dBFS), no background noise.
Names:    exactly these file names (lower case):

Numbers — one file each, the full Bangla word:
  0.ogg … 99.ogg      (শূন্য, এক, দুই, তিন … নিরানব্বই)

Words:
  sho.ogg     শো      (as in "তিন শো")
  hajar.ogg   হাজার
  lakh.ogg    লাখ
  taka.ogg    টাকা
  baki.ogg    বাকি
  pelam.ogg   পেলাম
  mot.ogg     মোট
  thaklo.ogg  থাকল
  aj.ogg      আজ

What the app says:
  baki:    আজ {amount} টাকা বাকি। মোট {total} টাকা।
  payment: {amount} টাকা পেলাম। বাকি থাকল {rest} টাকা।
  e.g. ৳১,২৩,৪৫৬ → 1 lakh 23 hajar 4 sho 56 → "এক লাখ তেইশ হাজার চার শো ছাপ্পান্ন"
(The customer's name can't be read from clips; with clips the baki sentence starts at "আজ".)
