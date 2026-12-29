# Google Play — Data safety answers (from build 71, v1.15.0)

A draft to copy into Play Console → Policy → App content → Data safety. Build 71 adds two things that
change the form: **opt-in anonymous usage + crash data** (since b134 to FaceLedger's own server; before: Firebase) and the
**online backup** — since b077 on FaceLedger's own server (the Cloudflare Worker that also does the login
and the licence; before: Firebase Auth with Google + Cloud Firestore). Google Drive is gone.

Keep your existing answers for what the app already sent before build 71 (shop login, licence and
device checks with the FaceLedger server). The rows below are what to **add or change**. You are
responsible for the final answers; check them against the Play help page before submitting.

## Overview questions

| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of the user data collected by your app encrypted in transit? | **Yes** (HTTPS/TLS: FaceLedger's server) |
| Do you provide a way for users to request that their data is deleted? | **Yes** — in the app: আরও → হিসাব নিরাপদে রাখা (Backup) → অনলাইন ব্যাকআপ → আরও → “অনলাইন ব্যাকআপ মুছুন”; usage data stops and is reset with the switch in আরও → গোপনীয়তা |

## Data types to declare (new in build 71)

| Category → type | Collected / shared | Optional? | Purposes | Why |
|---|---|---|---|---|
| Personal info → **User IDs** | Collected, not shared | Optional (online backup) | App functionality; Account management | The shop's FaceLedger account ID that owns its backups (the same account as the login) |
| App activity → **App interactions** | Collected, not shared | Optional (OFF until the owner taps হ্যাঁ) | Analytics | Only 8 events: app_open, sale_done{mode, by}, baki_collected{part}, customer_added{has_name, has_photo}, product_added{via}, camera_on, backup_done{where}, restore_done{where}. No amounts, names, phone numbers, photos or faces |
| App info and performance → **Crash logs** | Collected, not shared | Optional (same switch) | Analytics (app stability) | Our own crash notes (b134): the type of error, the class and line of our own code, the build and the Android version. Never the message text |
| App info and performance → **Diagnostics** | Collected, not shared | Optional (same switch) | Analytics | “Not responding” as Android reports it (the reason only), errors of the page (type, line, column) |

No **Device or other IDs** any more (b134): the server keeps totals per day and build, with no shop, phone or installation ID. The login token goes with the request and is only checked. The advertising ID is not collected (AD_ID permission removed).

“Not shared”: the data goes to FaceLedger's own server, on Cloudflare as a service provider, which Play does not count as sharing.

## Not declared, and why

- **The backup itself** (customers, sales, baki — never photos, voice notes or face data, which stay on the phone): it leaves the phone only encrypted with
  the owner’s backup password (AES-256-GCM, key from PBKDF2-SHA256 with 600,000 rounds). Neither
  FaceLedger nor Google can read it. Play’s rules say end-to-end-encrypted data that only the user can
  read does not need to be disclosed. The backup’s header (date, size, app version, chunk count) holds
  no personal data.
- **Photos / voice notes / face data**: never leave the phone (not in usage data, not in the online backup).
- **ভয়েস নোট (b083: the shopkeeper's own voice memos, microphone)**: recorded only when the shopkeeper taps 🎙;
  the audio is a file in the app's private storage. Never sent anywhere — not online, not in usage data, not in
  the online backup (neither the notes nor their audio). Kept only on the phone and in the phone backup file.
  Play Console: "Audio → Voice or sound recordings": collected? No (stays on the device).
- **Financial info**: never in usage data; in the online backup only encrypted as above.
- **Location**: not collected.

## Store listing / privacy policy

Update the privacy policy page linked from the listing to match the in-app গোপনীয়তা page: what stays on
the phone, the online backup (FaceLedger's own server on Cloudflare, encrypted with the owner’s password, newest 2 kept,
no photos, voice notes or face data), usage data (only after হ্যাঁ), and how to delete.
