# FaceLedger Online for Android

A native Android app (`.apk`) that wraps FaceLedger Online: all screens, rules, the SQLite engine and
the face-recognition models in one page, stored on the device. The shop logs in with a mobile number and
password; the licence server only handles login, licences and app updates.

- Application ID: `com.faceledger.online` (installs beside the offline FaceLedger, `com.faceledger.app`)
- App name: **FaceLedger Online**
- Its data is its own: Android keeps each application ID's storage apart. Its automatic backup file is
  `FaceLedgerOnline-backup.db`, so it never overwrites the offline app's `FaceLedger-backup.db` in a
  shared folder.

It is a [Capacitor](https://capacitorjs.com) wrapper: the page runs in the system WebView from a secure
local origin (`https://localhost`).

## Build the APK (GitHub Actions)

The Android SDK is not available in the Claude sandbox, so the APK is built by the workflow
**Build FaceLedger Online (Android)** (`.github/workflows/android.yml`). It runs only when you start
it (Actions → the workflow → Run workflow) and it publishes nothing: the APK is attached to the run for
14 days. Keep the repository private, because files attached to runs of a public repository can be
downloaded by anyone signed in to GitHub.

### One keystore, kept by you

Every build must be signed with the same key, or Android will refuse to update the app. Create the
keystore once and keep it (and its passwords) somewhere safe; if it is lost, shops must uninstall and
reinstall to get a new build.

```
keytool -genkeypair -v -keystore faceledger-online.keystore -alias faceledger-online \
  -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 faceledger-online.keystore        # paste the output into the secret below
```

Repository secrets (Settings → Secrets and variables → Actions):

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the keystore file, base64-encoded |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_KEY_ALIAS` | the alias (`faceledger-online` above) |
| `ANDROID_KEY_PASSWORD` | the key password (omit if it equals the keystore password) |

Without the keystore the build stops. There is no fallback key.

### Build number

The build number is the workflow's run number, so it rises with every build; the APK is named
`FaceLedger-b012-Online-v1.5.0-2026-12-01.apk` and Settings → About shows `1.5.0 · b012`. The app
installs an update only when the server's `build` is higher than its own. To start above a number
already in use, set the repository variable `FL_BUILD_OFFSET`.

## Build on your own machine

```
npm --prefix offline ci && npm --prefix mobile ci
cd mobile && bash scripts/fetch-face-models.sh
FL_BUILD=12 node scripts/prep-www.js && npx cap sync android
cd android && FL_BUILD=12 FL_RELEASE_KEYSTORE=/path/faceledger-online.keystore \
  FL_RELEASE_STOREPASS=... FL_RELEASE_KEYALIAS=faceledger-online ./gradlew :app:assembleRelease
```

A debug build (`./gradlew :app:assembleDebug`) is for developers only: it gets the application ID
`com.faceledger.online.debug` and Android's debug key, and is never given to shops.

## Updates

Each build is kept in this repository as a **draft** release `build-N` with the file
`FaceLedger-bNNN-Online-v…apk`. The licence server reads this repository's releases and offers a build
to shops only once its release is **published** (open the draft on GitHub and press Publish, or run the
workflow with "publish" ticked). Drafts are never offered. Devices ask the server
(`POST /api/v1/update`) when the app opens and at most every 6 hours; the answer's `url` is downloaded
and handed to Android's installer, which only accepts an APK of `com.faceledger.online` signed with the
same key.
