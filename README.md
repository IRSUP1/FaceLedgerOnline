# FaceLedger Online

FaceLedger Online is the FaceLedger shop app (face-recognition credit tracking, "baki khata") with an
**online login**. It is a separate Android app from the offline FaceLedger and installs beside it.

| | Offline FaceLedger | FaceLedger Online (this repository) |
|---|---|---|
| Repository | `IRSUP1/faceledger` | `IRSUP1/FaceLedgerOnline` |
| Android application ID | `com.faceledger.app` | `com.faceledger.online` |
| App name | FaceLedger | FaceLedger Online |
| Licence | 30-day keys from the Key Generator | Mobile number + password; licence signed by the server |
| Shop data | On the device | On the device (never uploaded) |

The source was copied from FaceLedger build **b106 (v1.5.0)**. Nothing here changes or releases the
offline app.

## What the server does (and does not do)

The licence server is already live and is **not** part of this repository:

- `serverUrl` and `licencePublicKey` are in [`offline/online.config.json`](offline/online.config.json)
  and are built into the app. Licences are verified **only** with that built-in key, never with a key
  a server sends.
- The app calls these endpoints: `POST /api/v1/phone-check`, `/signup`, `/activate` (login),
  `/logout`, `/sync` (licence check-in), `/password` and `/update`. The full description is in
  [`docs/ONLINE-SERVER-API.md`](docs/ONLINE-SERVER-API.md). It never calls `/admin` and holds no admin
  password or private key.
- **No shop data is uploaded.** The check-in always sends `"changes": []`. Customers, photos, face
  data and sales stay on the device, and no row is ever marked as waiting to upload. The page's
  content-security policy allows connections to the licence server only.

## Behaviour

- **Account:** a Bangladesh mobile number and a password (6 or more letters or numbers). There is
  no email anywhere. `01XXXXXXXXX`, `8801XXXXXXXXX`, `+8801XXXXXXXXX`, Bangla digits, spaces and dashes
  are accepted; the app sends `+8801XXXXXXXXX`. Numbers are always shown in English digits.
- **Welcome screen:** "Open a new shop" (amber) and "Log in", with the support number
  01344-472497, which opens the dialer wherever it appears.
- **Open a new shop:** step 1 (shop name, your name, mobile number; the server is asked whether the
  number is free) and step 2 (password twice). A "verify this number" step can be added between them
  later. The server refuses a second account for a number.
- **Log in:** number and password. Errors are shown under the field in the chosen language. Forgot
  password: call support (no self-service). The device name is filled in ("Shop phone") and can be
  changed from a small line at the bottom.
- **PIN:** after sign-up, or the first login on a device, only a 4-digit PIN is asked: the shop and
  owner names come from the account. Daily use is PIN or fingerprint; the password is asked again only
  after logging out (Settings > About > Log out of account) or on a new device.
- **Fingerprint offer:** shown once, only on a phone with a fingerprint sensor and a saved fingerprint.
- **Licence check-in:** when the app opens, then every 10 minutes while it is open, and from
  **Settings → About → Sync now**. A device removed on the server is logged out at its next check-in
  and the login screen returns; its records stay on the device.
- **Licence rules:** 7 days of grace after `validUntil`, then read-only; read-only after 30 days
  without a check-in (warning 5 days before); read-only when suspended. Setting the device's date back
  does not stretch a licence.
- **One subscription:** every shop with a valid licence gets every feature; the plan name the server
  writes on the licence is ignored and not shown (`ONE_SUBSCRIPTION` in `desktop/src/main/backend.js`).
  Expiry, grace and read-only work as before.
- **Account section** (Settings → Account): shows the shop name, owner name, login number, extra contact,
  address, plan and subscription. The owner can edit the shop name, owner name, address and extra contact,
  and change the password (enter the current one, then the new one). These profile fields are kept on the
  server account (shown in admin, survive reinstall); the login number is changed only by calling support.
- **Backups stay within one account:** a backup can be restored only into the shop account that made
  it (matched by the server-issued shop id, with the login number as a fallback). Restoring another
  shop's backup is refused, so one shop can never load and read another shop's customers, dues or faces.
  Moving to a new phone still works: log in to the same account, then restore.
- **Sale line items** are cards: a 40px product photo or first-letter tile, the name, a large
  quantity stepper (− / number / +, tap the number to type a decimal for kg goods), a unit-price
  field with a ৳ prefix, and the line total — so the quantity is always readable (it used to hide
  behind the unit label). Search, scan and product lists show the same thumbnail.
- **Cash sale** (Counter and Customers screens): a sale with no customer, for a buyer who pays on the spot.
  It is always paid in full (the screen shows the change to give back), counts in the day's money, reports
  and stock, and never creates a customer or a due. "Today's cash sales" lists them to reprint or cancel.
- **Product camera** (New sale → Camera): tells packaged goods apart by their look, no barcode needed. The
  shop shows the camera its own products (while selling, or Products → Show to camera); the app proposes
  the product and one tap adds it. A 6 MB picture network inside the app does this on the phone; no
  picture, look or product name is sent anywhere. Details and measured accuracy:
  [`docs/PRODUCT-CAMERA.md`](docs/PRODUCT-CAMERA.md).
- **Updates (Android):** the app asks the server when it opens and at most every 6 hours after that,
  and installs only a build higher than its own. It never contacts GitHub.

## Folders

| Folder | What it is |
|---|---|
| `offline/` | The app page: `node build.js` makes `dist/FaceLedgerOnline.htm` (one file) |
| `desktop/src/` | Shared screens (`renderer/`), rules and licence client (`main/`, `shared/`) used by the page |
| `mobile/` | The Android wrapper (Capacitor) and native camera / background / update code |
| `shared/` | Source of the files copied into `desktop/src/shared` by `scripts/sync-shared.js` |
| `offline/models/`, `tools/product-model/` | The product camera's picture network and the tools that made and measured it |
| `server/`, `web/`, `bridge/`, `desktop/` packaging, `docs/` | Carried over from FaceLedger and **not used** by FaceLedger Online (the old self-hosted sync server, browser app, camera bridge and their guides) |

## Build

```
cd offline && npm ci && npm run build        # dist/FaceLedgerOnline.htm
```

The Android APK is built by the **Build FaceLedger Online (Android)** workflow, which runs only when
started by hand and publishes nothing; see [`mobile/README.md`](mobile/README.md) for the signing
secrets. Every build is signed with one keystore that the owner keeps, and the build number goes up
with each run.

## Tests

```
node --disable-warning=ExperimentalWarning --test desktop/test/online.test.js desktop/test/productcam.test.js   # rules, against a stand-in server
cd offline && node test/online.js                                               # the real page in Chrome
cd offline && node test/productcam.js                                           # the product camera in Chrome
cd offline && node test/saleitems.js                                            # the sale line-item cards in Chrome
cd offline && node test/homekhata.js                                            # Home / Khata / Reports reorganisation in Chrome
```

Both use a stand-in licence server (`offline/test/mock-licence-server.js`) and a throw-away key. A test
build (`FL_ONLINE_TEST_CONFIG`) is written to `dist/FaceLedgerOnline-test.htm` and is never packaged.
