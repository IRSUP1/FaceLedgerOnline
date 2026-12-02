# FaceLedger Online: what the app expects from the licence server

The server is not in this repository. This is the contract the app is built against. All requests
are JSON over HTTPS; errors are `{ "code": "...", "error": "message" }`. The app shows its own Bangla
or English text for the codes listed here and uses `error` only for a code it does not know.

## Mobile numbers

Accounts are known by a Bangladesh mobile number. Accept `01XXXXXXXXX`, `8801XXXXXXXXX`,
`+8801XXXXXXXXX`, Bangla digits, spaces and dashes; valid = 11 digits starting `01[3-9]`. Store and
return `+8801XXXXXXXXX`. The app always sends that form, but the server must normalise too, and must
enforce one account per number itself (unique constraint). Keep a `phone_verified` flag (false for now).

## Endpoints

| # | Request | Success | Error codes |
|---|---|---|---|
| 1 | `POST /api/v1/phone-check` `{ phone }` | `{ available: true or false }` | `invalid` 400, `signup_closed` 403, `signup_limit` 429 |
| 2 | `POST /api/v1/signup` `{ shopName, ownerName, phone, password, deviceName, appVersion, installId }` (password 6+) | `{ deviceId, token, shop: { id, code, name, ownerName, phone }, licence, publicKey, trialDays }` | `invalid` 400, `phone_taken` 409, `trial_used` 403, `signup_limit` 429, `signup_closed` 403 |
| 3 | `POST /api/v1/activate` `{ phone, password, deviceName, appVersion }` | `{ deviceId, token, shop: { id, code, name, ownerName, phone }, licence, publicKey }` | `invalid` 400, `bad_credentials` 403, `locked` 429 (5 wrong tries, 5 minutes; `retryAfter` seconds), `suspended` 403, `device_limit` 403 (`limit`) |
| 4 | `POST /api/v1/logout`, `Authorization: Bearer <token>` | `{ ok: true }`; removes this device so its place in the device limit is free | none needed |
| 5 | `POST /api/v1/password` `{ phone, password, newPassword }` (newPassword 6+) | `{ ok: true }` | as login, plus `invalid` 400 |
| 6 | `POST /api/v1/sync`, Bearer, `{ schema, cursor, changes: [] }` | `{ pushed: { rejected: [] }, changes: [], cursor: 0, hasMore: false, licence, serverTime }` | `device_revoked` 401 |
| 7 | `POST /api/v1/update`, Bearer | `{ build, name, notes, url, size }` (build 0 = none) | `device_revoked` 401 |

`shop.ownerName` matters: on the first login on a new device the app names the owner from it and asks
only for a PIN. Without it the app has to ask for the name again.

`/api/v1/logout` matters when a shop is limited to one device: without it, a shop that logs out and
logs in again is refused with `device_limit`. The app tolerates a server that does not have the route
(it logs out locally), but the device then keeps its place on the server.

## Licence

Unchanged: `{ payload: { shopId, shopCode, shopName, deviceId, plan, features, validUntil, issuedAt,
suspended }, sig }`, Ed25519 over the canonical JSON of `payload`, verified only with the public key
built into the app.

## Account profile (v1.7.0 — new)

The app's Account section reads and edits profile fields kept on the account. Shop customers/sales are
never involved. The app expects:

### POST /api/v1/profile   Authorization: Bearer <device token>
- Body = the fields to change, any subset of: `{ shopName?, ownerName?, address?, extraPhone? }`.
  An **empty body `{}` reads only** (returns the current profile, changes nothing).
- Success 200 → the full profile:
  `{ shopName, ownerName, phone, extraPhone, address, plan, validUntil, suspended }`
  - `phone`, `plan`, `validUntil`, `suspended` are read-only (ignored if sent).
  - Trim and cap: shopName 1–120 (non-empty if sent), ownerName 1–80 (non-empty if sent),
    address 0–200, extraPhone 0–20 (free text — may be a landline, so don't force the 01[3-9] rule).
- Errors (same `{ code, error }` shape): `invalid` 400 (empty shopName/ownerName), `device_revoked` 401.
- Changing `shopName` / `ownerName` should also update what future licences and the admin page show.

### Also: include the profile fields in the shop object
`activate` and `signup` already return `shop: { id, code, name, ownerName, phone }`. Add `address` and
`extraPhone` to that object (empty string when unset) so a fresh login shows them without a second call.

The app degrades gracefully if this endpoint is missing (it keeps returning `not_supported` 404 for any
unknown `/api/v1/` route): the Account section still shows name/owner/number/plan and still changes the
password, and editing reports that an update is needed. So deploying the endpoint is what switches
profile editing on.
