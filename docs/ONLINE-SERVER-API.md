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
