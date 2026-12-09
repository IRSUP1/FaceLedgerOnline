# Google Play — Data safety answers (from build 71, v1.15.0)

A draft to copy into Play Console → Policy → App content → Data safety. Build 71 adds two things that
change the form: **opt-in anonymous usage + crash data** (Firebase Analytics + Crashlytics) and the
**online backup** (Firebase Auth with Google + Cloud Firestore). Google Drive is gone.

Keep your existing answers for what the app already sent before build 71 (shop login, licence and
device checks with the FaceLedger server). The rows below are what to **add or change**. You are
responsible for the final answers; check them against the Play help page before submitting.

## Overview questions

| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of the user data collected by your app encrypted in transit? | **Yes** (Firebase uses HTTPS/TLS) |
| Do you provide a way for users to request that their data is deleted? | **Yes** — in the app: আরও → হিসাব নিরাপদে রাখা (Backup) → অনলাইন ব্যাকআপ → আরও → “অনলাইন ব্যাকআপ মুছুন” / “অ্যাকাউন্ট মুছুন”; usage data stops and is reset with the switch in আরও → গোপনীয়তা |

## Data types to declare (new in build 71)

| Category → type | Collected / shared | Optional? | Purposes | Why |
|---|---|---|---|---|
| Personal info → **Email address** | Collected, not shared | Optional (only if the owner turns on the online backup) | App functionality; Account management | Google sign-in for the online backup (Firebase Authentication) |
| Personal info → **User IDs** | Collected, not shared | Optional (online backup) | App functionality; Account management | The Firebase user ID that owns `users/{uid}/backups` |
| App activity → **App interactions** | Collected, not shared | Optional (OFF until the owner taps হ্যাঁ) | Analytics | Only 8 events: app_open, sale_done{mode, by}, baki_collected{part}, customer_added{has_name, has_photo}, product_added{via}, camera_on, backup_done{where}, restore_done{where}. No amounts, names, phone numbers, photos or faces |
| App info and performance → **Crash logs** | Collected, not shared | Optional (same switch) | Analytics (app stability) | Crashlytics |
| App info and performance → **Diagnostics** | Collected, not shared | Optional (same switch) | Analytics | Crashlytics device metadata |
| Device or other IDs → **Device or other IDs** | Collected, not shared | Optional (same switch) | Analytics | Firebase app instance / installation IDs. The advertising ID is **not** collected (AD_ID permission removed; ADID and SSAID collection off; no ad personalisation) |

“Not shared”: Google (Firebase) acts as a service provider for the developer, which Play does not count as sharing.

## Not declared, and why

- **The backup itself** (customers, photos, faces, sales, baki): it leaves the phone only encrypted with
  the owner’s backup password (AES-256-GCM, key from PBKDF2-SHA256 with 600,000 rounds). Neither
  FaceLedger nor Google can read it. Play’s rules say end-to-end-encrypted data that only the user can
  read does not need to be disclosed. The backup’s header (date, size, app version, chunk count) holds
  no personal data.
- **Photos / face data / financial info**: never in usage data; in the backup only encrypted as above.
- **Location**: not collected.

## Store listing / privacy policy

Update the privacy policy page linked from the listing to match the in-app গোপনীয়তা page: what stays on
the phone, the online backup (Google Firebase, encrypted with the owner’s password, newest 2 kept,
face photos only if turned on), usage data (only after হ্যাঁ), and how to delete.
