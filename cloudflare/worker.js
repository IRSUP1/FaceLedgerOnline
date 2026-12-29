// FaceLedger licence server \u2014 Cloudflare Worker + D1.
// Licence-only: the app's sync uploads are accepted and discarded; nothing about
// customers, sales or faces is read or stored. The server only issues signed licences.
//
// App endpoints (already built into FaceLedger's online mode):
//   POST /api/v1/phone-check { phone }
//   POST /api/v1/signup     { shopName, ownerName, phone, password, deviceName, appVersion, installId }
//   POST /api/v1/activate   { phone, password, deviceName, appVersion }
//   POST /api/v1/password   { phone, password, newPassword }
//   POST /api/v1/sync       Authorization: Bearer <device token>
//   POST /api/v1/logout     Authorization: Bearer <device token>  -> removes this device
//   POST /api/v1/profile    Authorization: Bearer <device token>  -> read/update shop profile
//   GET|POST /api/v1/update Authorization: Bearer <device token>  -> latest APK info + signed link
//   POST /api/v1/catalog/lookup { barcode }  Authorization: Bearer <device token>
//   POST /api/v1/catalog/share  { item }     Authorization: Bearer <device token>
//        The shared product catalog: barcode -> English name, Bangla name, size, MRP, category. Nothing
//        else (no shop, staff, customer or sales data, no photos). Each shop counts once per barcode
//        (kept as a one-way hash, not the shop's id); a lookup gives the most-confirmed value per field.
//   POST /api/v1/usage { parts }  Authorization: Bearer <device token>   (b134, only if the shopkeeper said yes)
//        Counts, not events: how often each allowed thing happened per day and app build, and crashes (type and
//        code line only). The token is only checked: no shop, device, phone, address or id is kept with the counts.
//   GET  /dl/<build>/FaceLedger-b<build>.apk?e=..&s=..            -> APK from R2 (signed, expiring link)
// Admin:
//   GET  /admin             admin page
//   /admin/api/*            JSON API, Authorization: Bearer <ADMIN_TOKEN>


const ADMIN_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#1E3A5F">
<title>FaceLedger \u00b7 Admin</title>
<style>
:root{--bg:#F5F5F5;--card:#FFFFFF;--soft:#F7F7F7;--ink:#212121;--muted:#55606C;--line:#ECECEC;--navy:#1E3A5F;--navy2:#152B47;--tint:#E6EDF5;--amber:#F5A524;--amber2:#E0941A;--onamber:#1E1E1E;--bar:#1E3A5F;--sel:#1E3A5F;--onsel:#FFFFFF;--bad:#E03E3E;--badbg:#FDEAEA;--ok:#1F9D57;--okbg:#E8F6EE;--warn:#8A5A00;--warnbg:#FFF6E0;--btn:#EEF1F5;--field:#FFFFFF;--shadow:0 2px 10px rgba(0,0,0,.06);--acc:var(--navy)}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0D1520;--card:#16202D;--soft:#1D2938;--ink:#F2F2F2;--muted:#A7B1BD;--line:#2B3A4D;--tint:#2A2210;--amber2:#FFB94A;--onamber:#141414;--bar:#132235;--sel:#F5A524;--onsel:#141414;--bad:#FF6B6B;--badbg:#3A1C1E;--ok:#4CD28A;--okbg:#16301F;--warn:#FFC966;--warnbg:#2A2210;--btn:#1D2938;--field:#1D2938;--shadow:none;--acc:var(--amber);color-scheme:dark}}
:root[data-theme=dark]{--bg:#0D1520;--card:#16202D;--soft:#1D2938;--ink:#F2F2F2;--muted:#A7B1BD;--line:#2B3A4D;--tint:#2A2210;--amber2:#FFB94A;--onamber:#141414;--bar:#132235;--sel:#F5A524;--onsel:#141414;--bad:#FF6B6B;--badbg:#3A1C1E;--ok:#4CD28A;--okbg:#16301F;--warn:#FFC966;--warnbg:#2A2210;--btn:#1D2938;--field:#1D2938;--shadow:none;--acc:var(--amber);color-scheme:dark}
*{box-sizing:border-box}body{margin:0;font:15px/1.45 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--ink)}
header{background:var(--bar);color:#fff;padding:12px 12px;display:flex;align-items:center;gap:6px;position:sticky;top:0;z-index:2}
header b{font-size:17px}header b span{color:var(--amber)}header .sp{flex:1}header button{background:rgba(255,255,255,.14);color:#fff}
main{max-width:860px;margin:0 auto;padding:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;margin-bottom:12px;box-shadow:var(--shadow)}
h2{font-size:17px;margin:0 0 10px}h3{font-size:15px;margin:14px 0 8px}
input,select,textarea{width:100%;padding:10px;border:1px solid var(--line);border-radius:12px;font:inherit;background:var(--field);color:var(--ink)}
input:focus,select:focus,textarea:focus{outline:2px solid var(--acc);outline-offset:1px}
label{display:block;font-size:13px;color:var(--muted);margin-bottom:8px}
.row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
button{font:inherit;font-weight:600;border:0;border-radius:12px;padding:10px 14px;cursor:pointer;background:var(--btn);color:var(--ink)}
button.p{background:var(--amber);color:var(--onamber)}button.p:hover{background:var(--amber2)}button.d{background:var(--badbg);color:var(--bad)}button.s{padding:6px 10px;font-size:13px}button:disabled{opacity:.55}
a{color:var(--acc)}
.shop{display:flex;gap:10px;align-items:center;padding:12px 4px;border-bottom:1px solid var(--line);cursor:pointer}
.shop:last-child{border:0}.shop .n{flex:1;min-width:0}.shop .n div:first-child{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.muted{color:var(--muted);font-size:13px}
.chip{font-size:12px;padding:3px 8px;border-radius:99px;white-space:nowrap;font-weight:600}
.c-ok{background:var(--okbg);color:var(--ok)}.c-warn{background:var(--warnbg);color:var(--warn)}.c-bad{background:var(--badbg);color:var(--bad)}
.kv{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:14px}.kv div:nth-child(odd){color:var(--muted)}
.secret{font:600 18px ui-monospace,monospace;background:var(--tint);border:1px dashed var(--acc);border-radius:12px;padding:10px;margin:6px 0;word-break:break-all}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
.presets{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}.presets button.on{background:var(--sel);color:var(--onsel)}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:6px 4px;border-bottom:1px solid var(--line);text-align:left}
.err{color:var(--bad);font-size:14px;min-height:18px}
#toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:var(--navy2);color:#fff;padding:10px 16px;border-radius:12px;display:none;box-shadow:0 6px 20px rgba(0,0,0,.25)}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}.stats .card{margin:0;text-align:center}.stats b{font-size:22px;display:block;color:var(--acc)}
.tiles{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:12px}
@media(min-width:560px){.tiles{grid-template-columns:repeat(4,1fr)}}
.tile{display:flex;flex-direction:column;align-items:flex-start;gap:2px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;box-shadow:var(--shadow);text-align:left}
.tile b{font-size:20px;color:var(--acc);font-weight:700}.tile span{font-size:12px;color:var(--muted);font-weight:600}
.tile.amber{background:var(--warnbg);border-color:var(--amber)}.tile.amber b{color:var(--warn)}
.tile.on{outline:2px solid var(--acc);outline-offset:1px}
.srch{display:flex;gap:8px;margin-bottom:10px}.srch input{flex:1}
.chips{display:flex;gap:6px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:4px;margin-bottom:8px;scrollbar-width:none}.chips::-webkit-scrollbar{display:none}
.chips button{flex:0 0 auto;background:var(--btn);color:var(--ink);border-radius:99px;padding:7px 12px;font-size:13px;white-space:nowrap}
.chips button i{font-style:normal;opacity:.7;font-weight:700;margin-left:2px}
.chips button.on{background:var(--sel);color:var(--onsel)}.chips button.on i{opacity:.85}
.chips button.amberchip:not(.on){background:var(--warnbg);color:var(--warn)}
.sortline{font-size:13px;color:var(--muted);display:flex;align-items:center;gap:6px;margin-bottom:8px}.sortline select{width:auto;flex:1;padding:6px 8px}
.item{border-bottom:1px solid var(--line);padding:10px 2px}.item:last-child{border:0}
.item .shop{border:0;padding:0 0 2px;cursor:pointer}
.dot{width:10px;height:10px;border-radius:99px;flex:0 0 auto}
.d-ok{background:var(--ok)}.d-warn{background:var(--amber)}.d-bad{background:var(--bad)}.d-grey{background:var(--muted)}
.nm{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.meta{white-space:normal}
.abar{display:flex;gap:8px;align-items:center;margin-top:8px}
.abar .ren{flex:1;background:var(--amber);color:var(--onamber)}.abar .ren:hover{background:var(--amber2)}
.rnd{width:40px;height:40px;padding:0;border-radius:99px;background:var(--btn);color:var(--ink);font-size:17px;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.callw{text-decoration:none}
.sheet-bg{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;z-index:9}
.sheet{background:var(--card);width:100%;max-width:520px;border-radius:18px 18px 0 0;padding:16px;box-shadow:0 -6px 24px rgba(0,0,0,.25);max-height:90vh;overflow:auto}
@media(min-width:560px){.sheet-bg{align-items:center}.sheet{border-radius:18px}}
.sheet h3{margin:0 0 4px;font-size:17px}
.opt{display:block;width:100%;text-align:left;background:var(--btn);margin-top:8px}
.optrow{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}.optrow .opt-t{flex:1;min-width:72px}.optrow .opt-t.on{background:var(--sel);color:var(--onsel)}
.goodbox{background:var(--okbg);color:var(--ok);border-radius:12px;padding:10px;font-weight:700;margin:8px 0}
.row2{display:grid;grid-template-columns:1fr;gap:8px}
.info{display:grid;grid-template-columns:auto 1fr;gap:8px 14px;font-size:14px;align-items:center}.info .k{color:var(--muted)}
.grid4{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.grid4 button{width:100%}
.bars{display:flex;align-items:flex-end;gap:2px;height:120px}.bars div{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;font-size:9px;color:var(--muted)}.bars i{display:block;width:100%;background:var(--acc);border-radius:3px 3px 0 0;min-height:1px}
.axis{display:flex;justify-content:space-between;margin-top:4px}td.r,th.r{text-align:right}.mono{font-family:ui-monospace,monospace;font-size:12px;word-break:break-all}
.callmini{padding:4px 10px;font-size:13px;margin-left:8px}
</style></head><body>
<header><b>Face<span>Ledger</span> admin</b><span class="sp"></span><button class="s" id="lg">\u09ac\u09be\u0982\u09b2\u09be</button><button class="s" id="th">Dark</button><button class="s" id="logout" style="display:none">Log out</button></header>
<main id="app"></main><div id="toast"></div>
<script>
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const DAY=86400000;
const fmt=t=>t?new Date(t).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Dhaka"}):"\u2014";
const fmtT=t=>t?new Date(t).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Dhaka"}):"never";
let TOKEN=""; try{TOKEN=localStorage.getItem("fla.t")||""}catch{}
const BN={'Usage':'\u09ac\u09cd\u09af\u09ac\u09b9\u09be\u09b0',
'App opened (once per phone per day)':'\u0985\u09cd\u09af\u09be\u09aa \u0996\u09cb\u09b2\u09be (\u09aa\u09cd\u09b0\u09a4\u09bf \u09ab\u09cb\u09a8\u09c7 \u09a6\u09bf\u09a8\u09c7 \u098f\u0995\u09ac\u09be\u09b0)',
'Sales':'\u09ac\u09bf\u0995\u09cd\u09b0\u09bf',
'Baki collected':'\u09ac\u09be\u0995\u09bf \u0986\u09a6\u09be\u09af\u09bc',
'Customers added':'\u09a8\u09a4\u09c1\u09a8 \u0995\u09be\u09b8\u09cd\u099f\u09ae\u09be\u09b0',
'Products added':'\u09a8\u09a4\u09c1\u09a8 \u09aa\u09a3\u09cd\u09af',
'Camera used':'\u0995\u09cd\u09af\u09be\u09ae\u09c7\u09b0\u09be \u09ac\u09cd\u09af\u09ac\u09b9\u09be\u09b0',
'Backups':'\u09ac\u09cd\u09af\u09be\u0995\u0986\u09aa',
'Restores':'\u09ac\u09cd\u09af\u09be\u0995\u0986\u09aa \u09ab\u09c7\u09b0\u09a4 \u0986\u09a8\u09be',
'baki':'\u09ac\u09be\u0995\u09bf',
'by amount':'\u099f\u09be\u0995\u09be\u09b0 \u0985\u0999\u09cd\u0995\u09c7',
'by items':'\u09aa\u09a3\u09cd\u09af \u09a7\u09b0\u09c7',
'part':'\u0986\u0982\u09b6\u09bf\u0995',
'full':'\u09aa\u09c1\u09b0\u09cb',
'with name':'\u09a8\u09be\u09ae\u09b8\u09b9',
'no name':'\u09a8\u09be\u09ae \u099b\u09be\u09a1\u09bc\u09be',
'with photo':'\u099b\u09ac\u09bf\u09b8\u09b9',
'no photo':'\u099b\u09ac\u09bf \u099b\u09be\u09a1\u09bc\u09be',
'typed':'\u09b2\u09bf\u0996\u09c7',
'scanned':'\u09b8\u09cd\u0995\u09cd\u09af\u09be\u09a8 \u0995\u09b0\u09c7',
'online':'\u0985\u09a8\u09b2\u09be\u0987\u09a8',
'file':'\u09ab\u09be\u0987\u09b2',
'7 days':'\u09ed \u09a6\u09bf\u09a8',
'30 days':'\u09e9\u09e6 \u09a6\u09bf\u09a8',
'Only from phones whose owner said yes. Totals only: no shop, phone or person is kept.':'\u09b6\u09c1\u09a7\u09c1 \u09af\u09c7 \u09ae\u09be\u09b2\u09bf\u0995 \u09b9\u09cd\u09af\u09be\u0981 \u09ac\u09b2\u09c7\u099b\u09c7\u09a8 \u09a4\u09be\u0981\u09b0 \u09ab\u09cb\u09a8 \u09a5\u09c7\u0995\u09c7\u0964 \u09b6\u09c1\u09a7\u09c1 \u09ae\u09cb\u099f \u09b8\u0982\u0996\u09cd\u09af\u09be: \u0995\u09cb\u09a8\u09cb \u09a6\u09cb\u0995\u09be\u09a8, \u09ab\u09cb\u09a8 \u09ac\u09be \u09ae\u09be\u09a8\u09c1\u09b7\u09c7\u09b0 \u09aa\u09b0\u09bf\u099a\u09af\u09bc \u09b0\u09be\u0996\u09be \u09b9\u09af\u09bc \u09a8\u09be\u0964',
'Phones that opened the app per day, last 30 days':'\u09a6\u09bf\u09a8\u09c7 \u0995\u09a4\u099f\u09bf \u09ab\u09cb\u09a8 \u0985\u09cd\u09af\u09be\u09aa \u0996\u09c1\u09b2\u09c7\u099b\u09c7, \u0997\u09a4 \u09e9\u09e6 \u09a6\u09bf\u09a8',
'What is used':'\u0995\u09c0 \u0995\u09c0 \u09ac\u09cd\u09af\u09ac\u09b9\u09be\u09b0 \u09b9\u09af\u09bc',
'Event':'\u0995\u09be\u099c',
'By version':'\u09ad\u09be\u09b0\u09cd\u09b8\u09a8 \u0985\u09a8\u09c1\u09af\u09be\u09af\u09bc\u09c0',
'Version':'\u09ad\u09be\u09b0\u09cd\u09b8\u09a8',
'Crashes, newest first':'\u0985\u09cd\u09af\u09be\u09aa \u09ac\u09a8\u09cd\u09a7 \u09b9\u09af\u09bc\u09c7 \u09af\u09be\u0993\u09af\u09bc\u09be, \u09a8\u09a4\u09c1\u09a8 \u0986\u0997\u09c7',
'What and where':'\u0995\u09c0 \u0986\u09b0 \u0995\u09cb\u09a5\u09be\u09af\u09bc',
'Times':'\u0995\u09a4\u09ac\u09be\u09b0',
'App not responding':'\u0985\u09cd\u09af\u09be\u09aa \u09b8\u09be\u09a1\u09bc\u09be \u09a6\u09bf\u099a\u09cd\u099b\u09bf\u09b2 \u09a8\u09be',
'(cleared)':'(\u09ae\u09c1\u099b\u09c7 \u09ab\u09c7\u09b2\u09be)',
'email changed':'\u0987\u09ae\u09c7\u0987\u09b2 \u09ac\u09a6\u09b2',
'off':'\u09ac\u09a8\u09cd\u09a7',
'on':'\u099a\u09be\u09b2\u09c1',
'details':'\u09ac\u09bf\u09ac\u09b0\u09a3',
'unsuspended':'\u09b8\u09cd\u09a5\u0997\u09bf\u09a4 \u09a4\u09c1\u09b2\u09c7 \u09a8\u09c7\u0993\u09af\u09bc\u09be',
'suspended':'\u09b8\u09cd\u09a5\u0997\u09bf\u09a4',
'Log out':'\u09b2\u0997 \u0986\u0989\u099f',
'admin':'\u0985\u09cd\u09af\u09be\u09a1\u09ae\u09bf\u09a8',
'Dark':'\u09a1\u09be\u09b0\u09cd\u0995',
'Light':'\u09b2\u09be\u0987\u099f',
'Create your admin password':'\u0985\u09cd\u09af\u09be\u09a1\u09ae\u09bf\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09a4\u09c8\u09b0\u09bf \u0995\u09b0\u09c1\u09a8',
'First time setup. Choose a long password and save it somewhere safe. Anyone with it controls all subscriptions.':'\u09aa\u09cd\u09b0\u09a5\u09ae\u09ac\u09be\u09b0\u09c7\u09b0 \u09b8\u09c7\u099f\u0986\u09aa\u0964 \u098f\u0995\u099f\u09bf \u09b2\u09ae\u09cd\u09ac\u09be \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09a6\u09bf\u09a8 \u098f\u09ac\u0982 \u09a8\u09bf\u09b0\u09be\u09aa\u09a6 \u099c\u09be\u09af\u09bc\u0997\u09be\u09af\u09bc \u09b2\u09bf\u0996\u09c7 \u09b0\u09be\u0996\u09c1\u09a8\u0964 \u098f\u0987 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09af\u09be\u09b0 \u0995\u09be\u099b\u09c7 \u09a5\u09be\u0995\u09ac\u09c7 \u09b8\u09c7 \u09b8\u09ac \u09b8\u09be\u09ac\u09b8\u09cd\u0995\u09cd\u09b0\u09bf\u09aa\u09b6\u09a8 \u09a8\u09bf\u09af\u09bc\u09a8\u09cd\u09a4\u09cd\u09b0\u09a3 \u0995\u09b0\u09a4\u09c7 \u09aa\u09be\u09b0\u09ac\u09c7\u0964',
'New password (10+ characters)':'\u09a8\u09a4\u09c1\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 (\u0995\u09ae\u09aa\u0995\u09cd\u09b7\u09c7 \u09e7\u09e6 \u0985\u0995\u09cd\u09b7\u09b0)',
'Repeat password':'\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u0986\u09ac\u09be\u09b0 \u09b2\u09bf\u0996\u09c1\u09a8',
'Save and log in':'\u09b8\u09c7\u09ad \u0995\u09b0\u09c7 \u09b2\u0997\u0987\u09a8 \u0995\u09b0\u09c1\u09a8',
'Admin login':'\u0985\u09cd\u09af\u09be\u09a1\u09ae\u09bf\u09a8 \u09b2\u0997\u0987\u09a8',
'Staff username (leave empty if you are the owner)':'\u09b8\u09cd\u099f\u09be\u09ab \u0987\u0989\u099c\u09be\u09b0\u09a8\u09c7\u09ae (\u0986\u09aa\u09a8\u09bf \u09ae\u09be\u09b2\u09bf\u0995 \u09b9\u09b2\u09c7 \u09ab\u09be\u0981\u0995\u09be \u09b0\u09be\u0996\u09c1\u09a8)',
'Password':'\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1',
'Log in':'\u09b2\u0997\u0987\u09a8',
'\u2190 Settings':'\u2190 \u09b8\u09c7\u099f\u09bf\u0982\u09b8',
'\u2190 All shops':'\u2190 \u09b8\u09ac \u09a6\u09cb\u0995\u09be\u09a8',
'Values for the app':'\u0985\u09cd\u09af\u09be\u09aa\u09c7\u09b0 \u099c\u09a8\u09cd\u09af \u09ae\u09be\u09a8',
'Put these two values in the FaceLedger app config before building the APK.':'APK \u09ac\u09be\u09a8\u09be\u09a8\u09cb\u09b0 \u0986\u0997\u09c7 \u098f\u0987 \u09a6\u09c1\u099f\u09bf \u09ae\u09be\u09a8 FaceLedger \u0985\u09cd\u09af\u09be\u09aa\u09c7\u09b0 \u0995\u09a8\u09ab\u09bf\u0997\u09c7 \u09ac\u09b8\u09be\u09a8\u0964',
'Copy both':'\u09a6\u09c1\u099f\u09cb\u0987 \u0995\u09aa\u09bf \u0995\u09b0\u09c1\u09a8',
'Update storage is not connected yet: add an R2 bucket binding named APK to this Worker to upload APKs.':'\u0986\u09aa\u09a1\u09c7\u099f \u09b8\u09cd\u099f\u09cb\u09b0\u09c7\u099c \u098f\u0996\u09a8\u09cb \u09af\u09c1\u0995\u09cd\u09a4 \u09b9\u09af\u09bc\u09a8\u09bf: APK \u0986\u09aa\u09b2\u09cb\u09a1 \u0995\u09b0\u09a4\u09c7 \u098f\u0987 Worker-\u098f APK \u09a8\u09be\u09ae\u09c7 \u098f\u0995\u099f\u09bf R2 bucket binding \u09af\u09cb\u0997 \u0995\u09b0\u09c1\u09a8\u0964',
'Sign-up in the app':'\u0985\u09cd\u09af\u09be\u09aa\u09c7 \u09b8\u09be\u0987\u09a8-\u0986\u09aa',
'Allow new shops to sign up':'\u09a8\u09a4\u09c1\u09a8 \u09a6\u09cb\u0995\u09be\u09a8\u0995\u09c7 \u09b8\u09be\u0987\u09a8-\u0986\u09aa \u0995\u09b0\u09a4\u09c7 \u09a6\u09bf\u09a8',
'Free trial (days)':'\u09ab\u09cd\u09b0\u09bf \u099f\u09cd\u09b0\u09be\u09af\u09bc\u09be\u09b2 (\u09a6\u09bf\u09a8)',
'Plan during trial':'\u099f\u09cd\u09b0\u09be\u09af\u09bc\u09be\u09b2\u09c7\u09b0 \u09aa\u09cd\u09b2\u09cd\u09af\u09be\u09a8',
'Save':'\u09b8\u09c7\u09ad',
'Change admin password':'\u0985\u09cd\u09af\u09be\u09a1\u09ae\u09bf\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09ac\u09a6\u09b2\u09be\u09a8',
'Current password':'\u09ac\u09b0\u09cd\u09a4\u09ae\u09be\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1',
'Repeat new password':'\u09a8\u09a4\u09c1\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u0986\u09ac\u09be\u09b0 \u09b2\u09bf\u0996\u09c1\u09a8',
'Change password':'\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09ac\u09a6\u09b2\u09be\u09a8',
'Save the new password somewhere safe. There is no "forgot password" for the admin page.':'\u09a8\u09a4\u09c1\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09a8\u09bf\u09b0\u09be\u09aa\u09a6 \u099c\u09be\u09af\u09bc\u0997\u09be\u09af\u09bc \u09b2\u09bf\u0996\u09c7 \u09b0\u09be\u0996\u09c1\u09a8\u0964 \u0985\u09cd\u09af\u09be\u09a1\u09ae\u09bf\u09a8 \u09aa\u09c7\u099c\u09c7 "\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09ad\u09c1\u09b2\u09c7 \u0997\u09c7\u099b\u09bf" \u09b8\u09c1\u09ac\u09bf\u09a7\u09be \u09a8\u09c7\u0987\u0964',
'Copy message':'\u09ae\u09c7\u09b8\u09c7\u099c \u0995\u09aa\u09bf \u0995\u09b0\u09c1\u09a8',
'Done':'\u09a0\u09bf\u0995 \u0986\u099b\u09c7',
'Loading\u2026':'\u09b2\u09cb\u09a1 \u09b9\u099a\u09cd\u099b\u09c7\u2026',
'This month':'\u098f\u0987 \u09ae\u09be\u09b8',
'Today':'\u0986\u099c',
'Last month':'\u0997\u09a4 \u09ae\u09be\u09b8',
'+ New shop':'+ \u09a8\u09a4\u09c1\u09a8 \u09a6\u09cb\u0995\u09be\u09a8',
'Sort by':'\u09b8\u09be\u099c\u09be\u09a8',
'Expiry date (soonest first)':'\u09ae\u09c7\u09af\u09bc\u09be\u09a6 \u09b6\u09c7\u09b7\u09c7\u09b0 \u09a4\u09be\u09b0\u09bf\u0996 (\u0986\u0997\u09c7 \u09af\u09c7\u099f\u09be \u09b6\u09c7\u09b7)',
'Newest first':'\u09a8\u09a4\u09c1\u09a8 \u0986\u0997\u09c7',
'Name':'\u09a8\u09be\u09ae',
'Last seen':'\u09b8\u09b0\u09cd\u09ac\u09b6\u09c7\u09b7 \u09a6\u09c7\u0996\u09be',
'Latest payments':'\u09b8\u09be\u09ae\u09cd\u09aa\u09cd\u09b0\u09a4\u09bf\u0995 \u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f',
'Settings and tools':'\u09b8\u09c7\u099f\u09bf\u0982\u09b8 \u0993 \u099f\u09c1\u09b2\u09b8',
'Remind':'\u09ae\u09a8\u09c7 \u0995\u09b0\u09be\u09a8',
'No shops here.':'\u098f\u0996\u09be\u09a8\u09c7 \u0995\u09cb\u09a8\u09cb \u09a6\u09cb\u0995\u09be\u09a8 \u09a8\u09c7\u0987\u0964',
'Prices (\u09f3)':'\u09ae\u09c2\u09b2\u09cd\u09af (\u09f3)',
'When you renew a shop, the amount is filled in from here. Leave 0 for no fixed price.':'\u09a6\u09cb\u0995\u09be\u09a8 \u09a8\u09ac\u09be\u09af\u09bc\u09a8 \u0995\u09b0\u09be\u09b0 \u09b8\u09ae\u09af\u09bc \u099f\u09be\u0995\u09be\u09b0 \u0985\u0999\u09cd\u0995 \u098f\u0996\u09be\u09a8 \u09a5\u09c7\u0995\u09c7 \u09ac\u09b8\u09c7 \u09af\u09be\u09af\u09bc\u0964 \u09a8\u09bf\u09b0\u09cd\u09a6\u09bf\u09b7\u09cd\u099f \u09ae\u09c2\u09b2\u09cd\u09af \u09a8\u09be \u09a5\u09be\u0995\u09b2\u09c7 \u09e6 \u09b0\u09be\u0996\u09c1\u09a8\u0964',
'Renewal reminder message':'\u09a8\u09ac\u09be\u09af\u09bc\u09a8\u09c7\u09b0 \u09b0\u09bf\u09ae\u09be\u0987\u09a8\u09cd\u09a1\u09be\u09b0 \u09ae\u09c7\u09b8\u09c7\u099c',
'Used by the Remind button. {shop} = shop name, {date} = expiry date, {days} = days left.':'"\u09ae\u09a8\u09c7 \u0995\u09b0\u09be\u09a8" \u09ac\u09be\u099f\u09a8\u09c7 \u09ac\u09cd\u09af\u09ac\u09b9\u09be\u09b0 \u09b9\u09af\u09bc\u0964 {shop} = \u09a6\u09cb\u0995\u09be\u09a8\u09c7\u09b0 \u09a8\u09be\u09ae, {date} = \u09ae\u09c7\u09af\u09bc\u09be\u09a6 \u09b6\u09c7\u09b7\u09c7\u09b0 \u09a4\u09be\u09b0\u09bf\u0996, {days} = \u09ac\u09be\u0995\u09bf \u09a6\u09bf\u09a8\u0964',
'Staff logins':'\u09b8\u09cd\u099f\u09be\u09ab \u09b2\u0997\u0987\u09a8',
'Staff can see shops, add shops and renew them. They cannot see income, change settings, reset passwords, suspend or delete.':'\u09b8\u09cd\u099f\u09be\u09ab \u09a6\u09cb\u0995\u09be\u09a8 \u09a6\u09c7\u0996\u09a4\u09c7, \u09af\u09cb\u0997 \u0995\u09b0\u09a4\u09c7 \u0993 \u09a8\u09ac\u09be\u09af\u09bc\u09a8 \u0995\u09b0\u09a4\u09c7 \u09aa\u09be\u09b0\u09c7\u0964 \u09a4\u09be\u09b0\u09be \u0986\u09af\u09bc \u09a6\u09c7\u0996\u09a4\u09c7, \u09b8\u09c7\u099f\u09bf\u0982\u09b8 \u09ac\u09a6\u09b2\u09be\u09a4\u09c7, \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09b0\u09bf\u09b8\u09c7\u099f \u0995\u09b0\u09a4\u09c7, \u09b8\u09cd\u09a5\u0997\u09bf\u09a4 \u0995\u09b0\u09a4\u09c7 \u09ac\u09be \u09ae\u09c1\u099b\u09a4\u09c7 \u09aa\u09be\u09b0\u09c7 \u09a8\u09be\u0964',
'New password':'\u09a8\u09a4\u09c1\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1',
'Delete':'\u09ae\u09c1\u099b\u09c1\u09a8',
'Switch off':'\u09ac\u09a8\u09cd\u09a7 \u0995\u09b0\u09c1\u09a8',
'Switch on':'\u099a\u09be\u09b2\u09c1 \u0995\u09b0\u09c1\u09a8',
'On':'\u099a\u09be\u09b2\u09c1',
'Off':'\u09ac\u09a8\u09cd\u09a7',
'No staff logins yet.':'\u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb \u09b8\u09cd\u099f\u09be\u09ab \u09b2\u0997\u0987\u09a8 \u09a8\u09c7\u0987\u0964',
'Add staff login':'\u09b8\u09cd\u099f\u09be\u09ab \u09b2\u0997\u0987\u09a8 \u09af\u09cb\u0997 \u0995\u09b0\u09c1\u09a8',
'Username':'\u0987\u0989\u099c\u09be\u09b0\u09a8\u09c7\u09ae',
'Add':'\u09af\u09cb\u0997 \u0995\u09b0\u09c1\u09a8',
'Activity log':'\u0995\u09be\u09b0\u09cd\u09af\u0995\u09cd\u09b0\u09ae\u09c7\u09b0 \u09b2\u0997',
'Show older':'\u0986\u09b0\u09cb \u09aa\u09c1\u09b0\u09cb\u09a8\u09cb \u09a6\u09c7\u0996\u09be\u09a8',
'Nothing yet.':'\u098f\u0996\u09a8\u09cb \u0995\u09bf\u099b\u09c1 \u09a8\u09c7\u0987\u0964',
'Give these to your helper. The password is shown only now.':'\u098f\u0997\u09c1\u09b2\u09cb \u0986\u09aa\u09a8\u09be\u09b0 \u09b8\u09b9\u0995\u09be\u09b0\u09c0\u0995\u09c7 \u09a6\u09bf\u09a8\u0964 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09b6\u09c1\u09a7\u09c1 \u098f\u0996\u09a8\u0987 \u09a6\u09c7\u0996\u09be\u09a8\u09cb \u09b9\u099a\u09cd\u099b\u09c7\u0964',
'New shop':'\u09a8\u09a4\u09c1\u09a8 \u09a6\u09cb\u0995\u09be\u09a8',
'Shop name':'\u09a6\u09cb\u0995\u09be\u09a8\u09c7\u09b0 \u09a8\u09be\u09ae',
'Mobile number (their login)':'\u09ae\u09cb\u09ac\u09be\u0987\u09b2 \u09a8\u09ae\u09cd\u09ac\u09b0 (\u09a4\u09be\u09a6\u09c7\u09b0 \u09b2\u0997\u0987\u09a8)',
'Owner name':'\u09ae\u09be\u09b2\u09bf\u0995\u09c7\u09b0 \u09a8\u09be\u09ae',
'Plan':'\u09aa\u09cd\u09b2\u09cd\u09af\u09be\u09a8',
'Basic':'\u09ac\u09c7\u09b8\u09bf\u0995',
'Standard':'\u09b8\u09cd\u099f\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09be\u09b0\u09cd\u09a1',
'Pro':'\u09aa\u09cd\u09b0\u09cb',
'basic':'\u09ac\u09c7\u09b8\u09bf\u0995',
'standard':'\u09b8\u09cd\u099f\u09cd\u09af\u09be\u09a8\u09cd\u09a1\u09be\u09b0\u09cd\u09a1',
'pro':'\u09aa\u09cd\u09b0\u09cb',
'Free days to start (trial)':'\u09b6\u09c1\u09b0\u09c1\u09a4\u09c7 \u09ab\u09cd\u09b0\u09bf \u09a6\u09bf\u09a8 (\u099f\u09cd\u09b0\u09be\u09af\u09bc\u09be\u09b2)',
'Max devices':'\u09b8\u09b0\u09cd\u09ac\u09cb\u099a\u09cd\u099a \u09a1\u09bf\u09ad\u09be\u0987\u09b8',
'Notes':'\u09a8\u09cb\u099f',
'Create':'\u09a4\u09c8\u09b0\u09bf \u0995\u09b0\u09c1\u09a8',
'Cancel':'\u09ac\u09be\u09a4\u09bf\u09b2',
'Send these to the shop owner. The password is shown only now \u2014 you can reset it later.':'\u098f\u0997\u09c1\u09b2\u09cb \u09a6\u09cb\u0995\u09be\u09a8\u09c7\u09b0 \u09ae\u09be\u09b2\u09bf\u0995\u0995\u09c7 \u09aa\u09be\u09a0\u09be\u09a8\u0964 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09b6\u09c1\u09a7\u09c1 \u098f\u0996\u09a8\u0987 \u09a6\u09c7\u0996\u09be\u09a8\u09cb \u09b9\u099a\u09cd\u099b\u09c7 \u2014 \u09aa\u09b0\u09c7 \u09b0\u09bf\u09b8\u09c7\u099f \u0995\u09b0\u09a4\u09c7 \u09aa\u09be\u09b0\u09ac\u09c7\u09a8\u0964',
'Mobile number':'\u09ae\u09cb\u09ac\u09be\u0987\u09b2 \u09a8\u09ae\u09cd\u09ac\u09b0',
'Send on WhatsApp':'WhatsApp-\u098f \u09aa\u09be\u09a0\u09be\u09a8',
'Open shop':'\u09a6\u09cb\u0995\u09be\u09a8 \u0996\u09c1\u09b2\u09c1\u09a8',
'All shops':'\u09b8\u09ac \u09a6\u09cb\u0995\u09be\u09a8',
'Mobile':'\u09ae\u09cb\u09ac\u09be\u0987\u09b2',
'Valid until':'\u09ae\u09c7\u09af\u09bc\u09be\u09a6',
'Owner':'\u09ae\u09be\u09b2\u09bf\u0995',
'Devices':'\u09a1\u09bf\u09ad\u09be\u0987\u09b8',
'Created':'\u09a4\u09c8\u09b0\u09bf',
'\u2014 (none yet)':'\u2014 (\u098f\u0996\u09a8\u09cb \u09a8\u09c7\u0987)',
'no number':'\u09a8\u09ae\u09cd\u09ac\u09b0 \u09a8\u09c7\u0987',
'Send renewal reminder (WhatsApp)':'\u09a8\u09ac\u09be\u09af\u09bc\u09a8\u09c7\u09b0 \u09b0\u09bf\u09ae\u09be\u0987\u09a8\u09cd\u09a1\u09be\u09b0 \u09aa\u09be\u09a0\u09be\u09a8 (WhatsApp)',
'Copy reminder text':'\u09b0\u09bf\u09ae\u09be\u0987\u09a8\u09cd\u09a1\u09be\u09b0 \u0995\u09aa\u09bf \u0995\u09b0\u09c1\u09a8',
'Payment received \u2192 extend':'\u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f \u09aa\u09c7\u09af\u09bc\u09c7\u099b\u09bf \u2192 \u09ae\u09c7\u09af\u09bc\u09be\u09a6 \u09ac\u09be\u09a1\u09bc\u09be\u09a8',
'Days':'\u09a6\u09bf\u09a8',
'Amount (\u09f3)':'\u099f\u09be\u0995\u09be\u09b0 \u09aa\u09b0\u09bf\u09ae\u09be\u09a3 (\u09f3)',
'Method':'\u09ae\u09be\u09a7\u09cd\u09af\u09ae',
'Transaction ID':'\u099f\u09cd\u09b0\u09be\u09a8\u099c\u09cd\u09af\u09be\u0995\u09b6\u09a8 \u0986\u0987\u09a1\u09bf',
'Extend':'\u09ae\u09c7\u09af\u09bc\u09be\u09a6 \u09ac\u09be\u09a1\u09bc\u09be\u09a8',
'bkash':'\u09ac\u09bf\u0995\u09be\u09b6',
'nagad':'\u09a8\u0997\u09a6',
'rocket':'\u09b0\u0995\u09c7\u099f',
'cash':'\u09a8\u0997\u09a6 \u099f\u09be\u0995\u09be',
'bank':'\u09ac\u09cd\u09af\u09be\u0982\u0995',
'free':'\u09ab\u09cd\u09b0\u09bf',
'1 month':'\u09e7 \u09ae\u09be\u09b8',
'3 months':'\u09e9 \u09ae\u09be\u09b8',
'6 months':'\u09ec \u09ae\u09be\u09b8',
'1 year':'\u09e7 \u09ac\u099b\u09b0',
'Settings':'\u09b8\u09c7\u099f\u09bf\u0982\u09b8',
'Valid until (fix date)':'\u09ae\u09c7\u09af\u09bc\u09be\u09a6 (\u09a4\u09be\u09b0\u09bf\u0996 \u09a0\u09bf\u0995 \u0995\u09b0\u09c1\u09a8)',
'Suspend':'\u09b8\u09cd\u09a5\u0997\u09bf\u09a4 \u0995\u09b0\u09c1\u09a8',
'Unsuspend':'\u09b8\u09cd\u09a5\u0997\u09bf\u09a4 \u09a4\u09c1\u09b2\u09c7 \u09a8\u09bf\u09a8',
'Reset password (support)':'\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09b0\u09bf\u09b8\u09c7\u099f (\u09b8\u09be\u09aa\u09cb\u09b0\u09cd\u099f)',
'Type a new password for this number, or leave empty to make a random one.':'\u098f\u0987 \u09a8\u09ae\u09cd\u09ac\u09b0\u09c7\u09b0 \u099c\u09a8\u09cd\u09af \u09a8\u09a4\u09c1\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09b2\u09bf\u0996\u09c1\u09a8, \u0985\u09a5\u09ac\u09be \u09ab\u09be\u0981\u0995\u09be \u09b0\u09be\u0996\u09b2\u09c7 \u098f\u0995\u099f\u09bf \u098f\u09b2\u09cb\u09ae\u09c7\u09b2\u09cb \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09a4\u09c8\u09b0\u09bf \u09b9\u09ac\u09c7\u0964',
'Reset password':'\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09b0\u09bf\u09b8\u09c7\u099f',
'Not activated on any device yet.':'\u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb \u09a1\u09bf\u09ad\u09be\u0987\u09b8\u09c7 \u099a\u09be\u09b2\u09c1 \u09b9\u09af\u09bc\u09a8\u09bf\u0964',
'Payments':'\u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f',
'Date':'\u09a4\u09be\u09b0\u09bf\u0996',
'Remove':'\u09b8\u09b0\u09be\u09a8',
'Restore':'\u09ab\u09bf\u09b0\u09bf\u09af\u09bc\u09c7 \u0986\u09a8\u09c1\u09a8',
'No payments yet.':'\u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb \u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f \u09a8\u09c7\u0987\u0964',
'Delete this shop':'\u098f\u0987 \u09a6\u09cb\u0995\u09be\u09a8 \u09ae\u09c1\u099b\u09c1\u09a8',
'For test or junk accounts. Removes the shop, its devices and its payment history for good. To stop a real customer, use Suspend instead.':'\u099f\u09c7\u09b8\u09cd\u099f \u09ac\u09be \u0985\u09aa\u09cd\u09b0\u09af\u09bc\u09cb\u099c\u09a8\u09c0\u09af\u09bc \u0985\u09cd\u09af\u09be\u0995\u09be\u0989\u09a8\u09cd\u099f\u09c7\u09b0 \u099c\u09a8\u09cd\u09af\u0964 \u09a6\u09cb\u0995\u09be\u09a8, \u098f\u09b0 \u09a1\u09bf\u09ad\u09be\u0987\u09b8 \u0993 \u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f\u09c7\u09b0 \u0987\u09a4\u09bf\u09b9\u09be\u09b8 \u09b8\u09cd\u09a5\u09be\u09af\u09bc\u09c0\u09ad\u09be\u09ac\u09c7 \u09ae\u09c1\u099b\u09c7 \u09af\u09be\u09ac\u09c7\u0964 \u0986\u09b8\u09b2 \u0997\u09cd\u09b0\u09be\u09b9\u0995\u0995\u09c7 \u09a5\u09be\u09ae\u09be\u09a4\u09c7 \u099a\u09be\u0987\u09b2\u09c7 "\u09b8\u09cd\u09a5\u0997\u09bf\u09a4 \u0995\u09b0\u09c1\u09a8" \u09ac\u09cd\u09af\u09ac\u09b9\u09be\u09b0 \u0995\u09b0\u09c1\u09a8\u0964',
'Type the shop name to confirm':'\u09a8\u09bf\u09b6\u09cd\u099a\u09bf\u09a4 \u0995\u09b0\u09a4\u09c7 \u09a6\u09cb\u0995\u09be\u09a8\u09c7\u09b0 \u09a8\u09be\u09ae \u09b2\u09bf\u0996\u09c1\u09a8',
'Delete shop':'\u09a6\u09cb\u0995\u09be\u09a8 \u09ae\u09c1\u099b\u09c1\u09a8',
'App updates from GitHub':'GitHub \u09a5\u09c7\u0995\u09c7 \u0985\u09cd\u09af\u09be\u09aa \u0986\u09aa\u09a1\u09c7\u099f',
'Publish a release on GitHub as you do now (tag':'\u098f\u0996\u09a8\u0995\u09be\u09b0 \u09ae\u09a4\u09cb\u0987 GitHub-\u098f \u09b0\u09bf\u09b2\u09bf\u099c \u09aa\u09cd\u09b0\u0995\u09be\u09b6 \u0995\u09b0\u09c1\u09a8 (\u099f\u09cd\u09af\u09be\u0997',
', file':', \u09ab\u09be\u0987\u09b2',
'). Shops get it from this server; only logged-in devices can download. Mark a release as "pre-release" on GitHub to hide it from shops.':')\u0964 \u09a6\u09cb\u0995\u09be\u09a8\u0997\u09c1\u09b2\u09cb \u098f\u0987 \u09b8\u09be\u09b0\u09cd\u09ad\u09be\u09b0 \u09a5\u09c7\u0995\u09c7\u0987 \u0986\u09aa\u09a1\u09c7\u099f \u09aa\u09be\u09af\u09bc; \u09b6\u09c1\u09a7\u09c1 \u09b2\u0997\u0987\u09a8 \u0995\u09b0\u09be \u09a1\u09bf\u09ad\u09be\u0987\u09b8 \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1 \u0995\u09b0\u09a4\u09c7 \u09aa\u09be\u09b0\u09c7\u0964 \u0995\u09cb\u09a8\u09cb \u09b0\u09bf\u09b2\u09bf\u099c \u09a6\u09cb\u0995\u09be\u09a8 \u09a5\u09c7\u0995\u09c7 \u09b2\u09c1\u0995\u09be\u09a4\u09c7 GitHub-\u098f \u09b8\u09c7\u099f\u09bf\u0995\u09c7 "pre-release" \u0995\u09b0\u09c7 \u09a6\u09bf\u09a8\u0964',
'GitHub repository (owner/name)':'GitHub \u09b0\u09bf\u09aa\u09cb\u099c\u09bf\u099f\u09b0\u09bf (owner/name)',
'Check GitHub now':'\u098f\u0996\u09a8\u0987 GitHub \u09a6\u09c7\u0996\u09c1\u09a8',
'Uploaded files':'\u0986\u09aa\u09b2\u09cb\u09a1 \u0995\u09b0\u09be \u09ab\u09be\u0987\u09b2',
'Versions':'\u09ad\u09be\u09b0\u09cd\u09b8\u09a8',
'Download through server':'\u09b8\u09be\u09b0\u09cd\u09ad\u09be\u09b0 \u09a6\u09bf\u09af\u09bc\u09c7 \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1',
'Live':'\u099a\u09be\u09b2\u09c1',
'Old':'\u09aa\u09c1\u09b0\u09cb\u09a8\u09cb',
'Draft':'\u0996\u09b8\u09a1\u09bc\u09be',
'No usable releases found yet. Shops see no update.':'\u098f\u0996\u09a8\u09cb \u09ac\u09cd\u09af\u09ac\u09b9\u09be\u09b0\u09af\u09cb\u0997\u09cd\u09af \u0995\u09cb\u09a8\u09cb \u09b0\u09bf\u09b2\u09bf\u099c \u09aa\u09be\u0993\u09af\u09bc\u09be \u09af\u09be\u09af\u09bc\u09a8\u09bf\u0964 \u09a6\u09cb\u0995\u09be\u09a8\u0997\u09c1\u09b2\u09cb \u0995\u09cb\u09a8\u09cb \u0986\u09aa\u09a1\u09c7\u099f \u09a6\u09c7\u0996\u099b\u09c7 \u09a8\u09be\u0964',
'Enter your repository above to start. Shops see no update.':'\u09b6\u09c1\u09b0\u09c1 \u0995\u09b0\u09a4\u09c7 \u0989\u09aa\u09b0\u09c7 \u0986\u09aa\u09a8\u09be\u09b0 \u09b0\u09bf\u09aa\u09cb\u099c\u09bf\u099f\u09b0\u09bf \u09b2\u09bf\u0996\u09c1\u09a8\u0964 \u09a6\u09cb\u0995\u09be\u09a8\u0997\u09c1\u09b2\u09cb \u0995\u09cb\u09a8\u09cb \u0986\u09aa\u09a1\u09c7\u099f \u09a6\u09c7\u0996\u099b\u09c7 \u09a8\u09be\u0964',
'Upload new version':'\u09a8\u09a4\u09c1\u09a8 \u09ad\u09be\u09b0\u09cd\u09b8\u09a8 \u0986\u09aa\u09b2\u09cb\u09a1',
'APK file':'APK \u09ab\u09be\u0987\u09b2',
'Build number':'\u09ac\u09bf\u09b2\u09cd\u09a1 \u09a8\u09ae\u09cd\u09ac\u09b0',
'Version name':'\u09ad\u09be\u09b0\u09cd\u09b8\u09a8\u09c7\u09b0 \u09a8\u09be\u09ae',
'What\u2019s new (shown in the app)':'\u09a8\u09a4\u09c1\u09a8 \u0995\u09c0 \u0986\u099b\u09c7 (\u0985\u09cd\u09af\u09be\u09aa\u09c7 \u09a6\u09c7\u0996\u09be\u09ac\u09c7)',
'Upload as draft (shops don\u2019t see it until you publish)':'\u0996\u09b8\u09a1\u09bc\u09be \u09b9\u09bf\u09b8\u09c7\u09ac\u09c7 \u0986\u09aa\u09b2\u09cb\u09a1 (\u09aa\u09cd\u09b0\u0995\u09be\u09b6 \u09a8\u09be \u0995\u09b0\u09be \u09aa\u09b0\u09cd\u09af\u09a8\u09cd\u09a4 \u09a6\u09cb\u0995\u09be\u09a8 \u09a6\u09c7\u0996\u09ac\u09c7 \u09a8\u09be)',
'Upload':'\u0986\u09aa\u09b2\u09cb\u09a1',
'Download':'\u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1',
'Publish':'\u09aa\u09cd\u09b0\u0995\u09be\u09b6 \u0995\u09b0\u09c1\u09a8',
'Unpublish':'\u09aa\u09cd\u09b0\u0995\u09be\u09b6 \u09ac\u09a8\u09cd\u09a7 \u0995\u09b0\u09c1\u09a8',
'No versions uploaded yet. Shops see no update.':'\u098f\u0996\u09a8\u09cb \u0995\u09cb\u09a8\u09cb \u09ad\u09be\u09b0\u09cd\u09b8\u09a8 \u0986\u09aa\u09b2\u09cb\u09a1 \u09b9\u09af\u09bc\u09a8\u09bf\u0964 \u09a6\u09cb\u0995\u09be\u09a8\u0997\u09c1\u09b2\u09cb \u0995\u09cb\u09a8\u09cb \u0986\u09aa\u09a1\u09c7\u099f \u09a6\u09c7\u0996\u099b\u09c7 \u09a8\u09be\u0964',
'Search shop, owner or mobile number':'\u09a6\u09cb\u0995\u09be\u09a8, \u09ae\u09be\u09b2\u09bf\u0995 \u09ac\u09be \u09ae\u09cb\u09ac\u09be\u0987\u09b2 \u09a8\u09ae\u09cd\u09ac\u09b0 \u0996\u09c1\u0981\u099c\u09c1\u09a8',
'New password (6+ characters)':'\u09a8\u09a4\u09c1\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 (\u0995\u09ae\u09aa\u0995\u09cd\u09b7\u09c7 \u09ec \u0985\u0995\u09cd\u09b7\u09b0)',
'Wrong username or password':'\u0987\u0989\u099c\u09be\u09b0\u09a8\u09c7\u09ae \u09ac\u09be \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09ad\u09c1\u09b2',
'Copied':'\u0995\u09aa\u09bf \u09b9\u09af\u09bc\u09c7\u099b\u09c7',
'The two passwords are different':'\u09a6\u09c1\u099f\u09bf \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09ae\u09bf\u09b2\u099b\u09c7 \u09a8\u09be',
'Saved':'\u09b8\u09c7\u09ad \u09b9\u09af\u09bc\u09c7\u099b\u09c7',
'The current password is wrong':'\u09ac\u09b0\u09cd\u09a4\u09ae\u09be\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09ad\u09c1\u09b2',
'The two new passwords are different':'\u09a8\u09a4\u09c1\u09a8 \u09a6\u09c1\u099f\u09bf \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09ae\u09bf\u09b2\u099b\u09c7 \u09a8\u09be',
'The new password is the same as the current one':'\u09a8\u09a4\u09c1\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u0986\u0997\u09c7\u09b0\u099f\u09bf\u09b0 \u09ae\u09a4\u09cb\u0987',
'Admin password changed':'\u0985\u09cd\u09af\u09be\u09a1\u09ae\u09bf\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09ac\u09a6\u09b2\u09be\u09a8\u09cb \u09b9\u09af\u09bc\u09c7\u099b\u09c7',
'Download failed':'\u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1 \u09b9\u09af\u09bc\u09a8\u09bf',
'Downloaded':'\u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1 \u09b9\u09af\u09bc\u09c7\u099b\u09c7',
'Delete this staff login?':'\u098f\u0987 \u09b8\u09cd\u099f\u09be\u09ab \u09b2\u0997\u0987\u09a8 \u09ae\u09c1\u099b\u09ac\u09c7\u09a8?',
'Payment removed':'\u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f \u09b8\u09b0\u09be\u09a8\u09cb \u09b9\u09af\u09bc\u09c7\u099b\u09c7',
'Shop deleted':'\u09a6\u09cb\u0995\u09be\u09a8 \u09ae\u09c1\u099b\u09c7 \u09ab\u09c7\u09b2\u09be \u09b9\u09af\u09bc\u09c7\u099b\u09c7',
'Add a mobile number first, then Save':'\u0986\u0997\u09c7 \u09ae\u09cb\u09ac\u09be\u0987\u09b2 \u09a8\u09ae\u09cd\u09ac\u09b0 \u09a6\u09bf\u09a8, \u09a4\u09be\u09b0\u09aa\u09b0 \u09b8\u09c7\u09ad \u0995\u09b0\u09c1\u09a8',
'The password needs at least 6 characters':'\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u0995\u09ae\u09aa\u0995\u09cd\u09b7\u09c7 \u09ec \u0985\u0995\u09cd\u09b7\u09b0\u09c7\u09b0 \u09b9\u09a4\u09c7 \u09b9\u09ac\u09c7',
'The password needs at least 6 characters.':'\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u0995\u09ae\u09aa\u0995\u09cd\u09b7\u09c7 \u09ec \u0985\u0995\u09cd\u09b7\u09b0\u09c7\u09b0 \u09b9\u09a4\u09c7 \u09b9\u09ac\u09c7\u0964',
'Remove this device? It will stop working at its next sync.':'\u098f\u0987 \u09a1\u09bf\u09ad\u09be\u0987\u09b8 \u09b8\u09b0\u09be\u09ac\u09c7\u09a8? \u09aa\u09b0\u09c7\u09b0 \u09b8\u09bf\u0999\u09cd\u0995\u09c7 \u098f\u099f\u09bf \u0995\u09be\u099c \u0995\u09b0\u09be \u09ac\u09a8\u09cd\u09a7 \u0995\u09b0\u09ac\u09c7\u0964',
'Upload failed. Check the internet and try again.':'\u0986\u09aa\u09b2\u09cb\u09a1 \u09b9\u09af\u09bc\u09a8\u09bf\u0964 \u0987\u09a8\u09cd\u099f\u09be\u09b0\u09a8\u09c7\u099f \u09a6\u09c7\u0996\u09c7 \u0986\u09ac\u09be\u09b0 \u099a\u09c7\u09b7\u09cd\u099f\u09be \u0995\u09b0\u09c1\u09a8\u0964',
'Cleared':'\u09ae\u09c1\u099b\u09c7 \u09ab\u09c7\u09b2\u09be \u09b9\u09af\u09bc\u09c7\u099b\u09c7',
'All':'\u09b8\u09ac',
'Active':'\u09b8\u0995\u09cd\u09b0\u09bf\u09af\u09bc',
'Expiring \u22647d':'\u09ed \u09a6\u09bf\u09a8\u09c7\u09b0 \u09ae\u09a7\u09cd\u09af\u09c7 \u09b6\u09c7\u09b7',
'Expired':'\u09ae\u09c7\u09af\u09bc\u09be\u09a6 \u09b6\u09c7\u09b7',
'Suspended':'\u09b8\u09cd\u09a5\u0997\u09bf\u09a4',
'Signed up in app':'\u0985\u09cd\u09af\u09be\u09aa\u09c7 \u09b8\u09be\u0987\u09a8-\u0986\u09aa \u0995\u09b0\u09be',
'signed up in app':'\u0985\u09cd\u09af\u09be\u09aa\u09c7 \u09b8\u09be\u0987\u09a8-\u0986\u09aa \u0995\u09b0\u09be',
'removed':'\u09b8\u09b0\u09be\u09a8\u09cb \u09b9\u09af\u09bc\u09c7\u099b\u09c7',
'Prices and reminder message':'\u09ae\u09c2\u09b2\u09cd\u09af \u0993 \u09b0\u09bf\u09ae\u09be\u0987\u09a8\u09cd\u09a1\u09be\u09b0 \u09ae\u09c7\u09b8\u09c7\u099c',
'Sign-up settings':'\u09b8\u09be\u0987\u09a8-\u0986\u09aa \u09b8\u09c7\u099f\u09bf\u0982\u09b8',
'App updates (APK)':'\u0985\u09cd\u09af\u09be\u09aa \u0986\u09aa\u09a1\u09c7\u099f (APK)',
'Download shops for Excel':'\u09a6\u09cb\u0995\u09be\u09a8\u09c7\u09b0 \u09a4\u09be\u09b2\u09bf\u0995\u09be \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1 (Excel)',
'Download payments for Excel':'\u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f\u09c7\u09b0 \u09a4\u09be\u09b2\u09bf\u0995\u09be \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1 (Excel)',
'Access token: set (private repositories work).':'\u0985\u09cd\u09af\u09be\u0995\u09cd\u09b8\u09c7\u09b8 \u099f\u09cb\u0995\u09c7\u09a8: \u09a6\u09c7\u0993\u09af\u09bc\u09be \u0986\u099b\u09c7 (\u09aa\u09cd\u09b0\u09be\u0987\u09ad\u09c7\u099f \u09b0\u09bf\u09aa\u09cb\u099c\u09bf\u099f\u09b0\u09bf \u099a\u09b2\u09ac\u09c7)\u0964',
'Access token: not set. Fine for a public repository. For a private one, add a secret named GITHUB_TOKEN to this Worker in Cloudflare.':'\u0985\u09cd\u09af\u09be\u0995\u09cd\u09b8\u09c7\u09b8 \u099f\u09cb\u0995\u09c7\u09a8: \u09a6\u09c7\u0993\u09af\u09bc\u09be \u09a8\u09c7\u0987\u0964 \u09aa\u09be\u09ac\u09b2\u09bf\u0995 \u09b0\u09bf\u09aa\u09cb\u099c\u09bf\u099f\u09b0\u09bf\u09b0 \u099c\u09a8\u09cd\u09af \u09a0\u09bf\u0995 \u0986\u099b\u09c7\u0964 \u09aa\u09cd\u09b0\u09be\u0987\u09ad\u09c7\u099f \u09b9\u09b2\u09c7 Cloudflare-\u098f \u098f\u0987 Worker-\u098f GITHUB_TOKEN \u09a8\u09be\u09ae\u09c7 \u098f\u0995\u099f\u09bf secret \u09af\u09cb\u0997 \u0995\u09b0\u09c1\u09a8\u0964',
'Wrong password':'\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09ad\u09c1\u09b2',
'Only the owner can do this.':'\u098f\u099f\u09bf \u09b6\u09c1\u09a7\u09c1 \u09ae\u09be\u09b2\u09bf\u0995 \u0995\u09b0\u09a4\u09c7 \u09aa\u09be\u09b0\u09c7\u09a8\u0964',
'Shop name is required':'\u09a6\u09cb\u0995\u09be\u09a8\u09c7\u09b0 \u09a8\u09be\u09ae \u09a6\u09bf\u09a4\u09c7 \u09b9\u09ac\u09c7',
'A valid Bangladesh mobile number is required (01XXXXXXXXX)':'\u09b8\u09a0\u09bf\u0995 \u09ac\u09be\u0982\u09b2\u09be\u09a6\u09c7\u09b6\u09bf \u09ae\u09cb\u09ac\u09be\u0987\u09b2 \u09a8\u09ae\u09cd\u09ac\u09b0 \u09a6\u09bf\u09a8 (01XXXXXXXXX)',
'This mobile number already has an account':'\u098f\u0987 \u09ae\u09cb\u09ac\u09be\u0987\u09b2 \u09a8\u09ae\u09cd\u09ac\u09b0\u09c7 \u0986\u0997\u09c7 \u09a5\u09c7\u0995\u09c7\u0987 \u0985\u09cd\u09af\u09be\u0995\u09be\u0989\u09a8\u09cd\u099f \u0986\u099b\u09c7',
'Days must be 1\u20133660':'\u09a6\u09bf\u09a8 \u09e7 \u09a5\u09c7\u0995\u09c7 \u09e9\u09ec\u09ec\u09e6-\u098f\u09b0 \u09ae\u09a7\u09cd\u09af\u09c7 \u09b9\u09a4\u09c7 \u09b9\u09ac\u09c7',
'Type the shop name exactly to delete it.':'\u09ae\u09c1\u099b\u09a4\u09c7 \u09b9\u09b2\u09c7 \u09a6\u09cb\u0995\u09be\u09a8\u09c7\u09b0 \u09a8\u09be\u09ae \u09b9\u09c1\u09ac\u09b9\u09c1 \u09b2\u09bf\u0996\u09c1\u09a8\u0964',
'Use at least 10 characters':'\u0995\u09ae\u09aa\u0995\u09cd\u09b7\u09c7 \u09e7\u09e6 \u0985\u0995\u09cd\u09b7\u09b0 \u09a6\u09bf\u09a8',
'Username: 3-30 letters, numbers, dot, dash or underscore':'\u0987\u0989\u099c\u09be\u09b0\u09a8\u09c7\u09ae: \u09e9-\u09e9\u09e6\u099f\u09bf \u0987\u0982\u09b0\u09c7\u099c\u09bf \u0985\u0995\u09cd\u09b7\u09b0, \u09b8\u0982\u0996\u09cd\u09af\u09be, \u09a1\u099f, \u09a1\u09cd\u09af\u09be\u09b6 \u09ac\u09be \u0986\u09a8\u09cd\u09a1\u09be\u09b0\u09b8\u09cd\u0995\u09cb\u09b0',
'That username is already used':'\u098f\u0987 \u0987\u0989\u099c\u09be\u09b0\u09a8\u09c7\u09ae \u0986\u0997\u09c7 \u09a5\u09c7\u0995\u09c7\u0987 \u0986\u099b\u09c7',
'Shop not found':'\u09a6\u09cb\u0995\u09be\u09a8 \u09aa\u09be\u0993\u09af\u09bc\u09be \u09af\u09be\u09af\u09bc\u09a8\u09bf',
'Payment not found':'\u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f \u09aa\u09be\u0993\u09af\u09bc\u09be \u09af\u09be\u09af\u09bc\u09a8\u09bf',
'Server error, try again':'\u09b8\u09be\u09b0\u09cd\u09ad\u09be\u09b0\u09c7 \u09b8\u09ae\u09b8\u09cd\u09af\u09be, \u0986\u09ac\u09be\u09b0 \u099a\u09c7\u09b7\u09cd\u099f\u09be \u0995\u09b0\u09c1\u09a8',
'Write it as owner/name, for example IRSUP1/faceledger':'owner/name \u0986\u0995\u09be\u09b0\u09c7 \u09b2\u09bf\u0996\u09c1\u09a8, \u09af\u09c7\u09ae\u09a8 IRSUP1/faceledger',
'GitHub cannot find that repository (if it is private, the GITHUB_TOKEN secret is missing or wrong)':'GitHub \u098f\u0987 \u09b0\u09bf\u09aa\u09cb\u099c\u09bf\u099f\u09b0\u09bf \u0996\u09c1\u0981\u099c\u09c7 \u09aa\u09be\u099a\u09cd\u099b\u09c7 \u09a8\u09be (\u09aa\u09cd\u09b0\u09be\u0987\u09ad\u09c7\u099f \u09b9\u09b2\u09c7 GITHUB_TOKEN secret \u09a8\u09c7\u0987 \u09ac\u09be \u09ad\u09c1\u09b2)',
'GitHub rejected the GITHUB_TOKEN':'GitHub \u098f\u0987 GITHUB_TOKEN \u0997\u09cd\u09b0\u09b9\u09a3 \u0995\u09b0\u09c7\u09a8\u09bf',
'GitHub is limiting requests right now':'GitHub \u098f\u0996\u09a8 \u0985\u09a8\u09c1\u09b0\u09cb\u09a7 \u09b8\u09c0\u09ae\u09bf\u09a4 \u0995\u09b0\u099b\u09c7',
'Could not reach GitHub':'GitHub-\u098f \u09aa\u09cc\u0981\u099b\u09be\u09a8\u09cb \u09af\u09be\u09af\u09bc\u09a8\u09bf',
'Added shop':'\u09a6\u09cb\u0995\u09be\u09a8 \u09af\u09cb\u0997',
'Edited shop':'\u09a6\u09cb\u0995\u09be\u09a8 \u09b8\u09ae\u09cd\u09aa\u09be\u09a6\u09a8\u09be',
'Signed up':'\u09b8\u09be\u0987\u09a8-\u0986\u09aa',
'Renewed':'\u09a8\u09ac\u09be\u09af\u09bc\u09a8',
'Changed prices or reminder text':'\u09ae\u09c2\u09b2\u09cd\u09af \u09ac\u09be \u09b0\u09bf\u09ae\u09be\u0987\u09a8\u09cd\u09a1\u09be\u09b0 \u09ac\u09a6\u09b2',
'Added staff login':'\u09b8\u09cd\u099f\u09be\u09ab \u09b2\u0997\u0987\u09a8 \u09af\u09cb\u0997',
'Reset staff password':'\u09b8\u09cd\u099f\u09be\u09ab \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09b0\u09bf\u09b8\u09c7\u099f',
'Removed payment':'\u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f \u09b8\u09b0\u09be\u09a8\u09cb',
'Reset shop password':'\u09a6\u09cb\u0995\u09be\u09a8\u09c7\u09b0 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09b0\u09bf\u09b8\u09c7\u099f',
'Deleted shop':'\u09a6\u09cb\u0995\u09be\u09a8 \u09ae\u09cb\u099b\u09be',
'Downloaded shops list':'\u09a6\u09cb\u0995\u09be\u09a8\u09c7\u09b0 \u09a4\u09be\u09b2\u09bf\u0995\u09be \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1',
'Downloaded payments list':'\u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f\u09c7\u09b0 \u09a4\u09be\u09b2\u09bf\u0995\u09be \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1',
'Switched staff login off':'\u09b8\u09cd\u099f\u09be\u09ab \u09b2\u0997\u0987\u09a8 \u09ac\u09a8\u09cd\u09a7',
'Switched staff login on':'\u09b8\u09cd\u099f\u09be\u09ab \u09b2\u0997\u0987\u09a8 \u099a\u09be\u09b2\u09c1',
'Deleted staff login':'\u09b8\u09cd\u099f\u09be\u09ab \u09b2\u0997\u0987\u09a8 \u09ae\u09cb\u099b\u09be',
'Changed the admin password':'\u0985\u09cd\u09af\u09be\u09a1\u09ae\u09bf\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09ac\u09a6\u09b2',
'Changed sign-up settings':'\u09b8\u09be\u0987\u09a8-\u0986\u09aa \u09b8\u09c7\u099f\u09bf\u0982\u09b8 \u09ac\u09a6\u09b2',
'Changed update repository':'\u0986\u09aa\u09a1\u09c7\u099f \u09b0\u09bf\u09aa\u09cb\u099c\u09bf\u099f\u09b0\u09bf \u09ac\u09a6\u09b2',
'Removed device':'\u09a1\u09bf\u09ad\u09be\u0987\u09b8 \u09b8\u09b0\u09be\u09a8\u09cb',
'Restored device':'\u09a1\u09bf\u09ad\u09be\u0987\u09b8 \u09ab\u09c7\u09b0\u09a4',
'App sign-up':'\u0985\u09cd\u09af\u09be\u09aa \u09b8\u09be\u0987\u09a8-\u0986\u09aa',
'never':'\u0995\u0996\u09a8\u09cb \u09a8\u09be',
'Active':'\u099a\u09be\u09b2\u09c1',
'Expired':'\u09b6\u09c7\u09b7',
'Suspended':'\u09ac\u09a8\u09cd\u09a7',
'Suspend':'\u09ac\u09a8\u09cd\u09a7 \u0995\u09b0\u09c1\u09a8',
'Expiring':'\u09b6\u09c7\u09b7 \u09b9\u099a\u09cd\u099b\u09c7',
'Expiring \u22647d':'\u09ed \u09a6\u09bf\u09a8\u09c7 \u09b6\u09c7\u09b7',
'Last seen':'\u09b6\u09c7\u09b7 \u09a6\u09c7\u0996\u09be',
'Renew':'\u09b0\u09bf\u09a8\u09bf\u0989',
'Call':'\u0995\u09b2',
'In app':'\u0985\u09cd\u09af\u09be\u09aa\u09c7',
'Add time':'\u09b8\u09ae\u09af\u09bc \u09af\u09cb\u0997 \u0995\u09b0\u09c1\u09a8',
'month':'\u09ae\u09be\u09b8',
'months':'\u09ae\u09be\u09b8',
'days':'\u09a6\u09bf\u09a8',
'New expiry':'\u09a8\u09a4\u09c1\u09a8 \u09ae\u09c7\u09af\u09bc\u09be\u09a6',
'Amount received':'\u09af\u09c7 \u099f\u09be\u0995\u09be \u09aa\u09c7\u09af\u09bc\u09c7\u099b\u09c7\u09a8',
'Save & record':'\u09b8\u09c7\u09ad \u0995\u09b0\u09c1\u09a8',
'Expiry':'\u09ae\u09c7\u09af\u09bc\u09be\u09a6',
'Signed up':'\u09b8\u09be\u0987\u09a8 \u0986\u09aa',
'Reactivate':'\u0986\u09ac\u09be\u09b0 \u099a\u09be\u09b2\u09c1 \u0995\u09b0\u09c1\u09a8',
'Reset device':'\u09a1\u09bf\u09ad\u09be\u0987\u09b8 \u09b0\u09bf\u09b8\u09c7\u099f',
'Change plan':'\u09aa\u09cd\u09b2\u09cd\u09af\u09be\u09a8 \u09ac\u09a6\u09b2\u09be\u09a8',
'Payment history':'\u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f \u09b9\u09bf\u09b8\u09cd\u099f\u09b0\u09bf',
'Search shop, owner or number':'\u09a6\u09cb\u0995\u09be\u09a8, \u09ae\u09be\u09b2\u09bf\u0995 \u09ac\u09be \u09a8\u09ae\u09cd\u09ac\u09b0 \u0996\u09c1\u0981\u099c\u09c1\u09a8',
'Leave empty to make a random one.':'\u09ab\u09be\u0981\u0995\u09be \u09b0\u09be\u0996\u09b2\u09c7 \u098f\u09b2\u09cb\u09ae\u09c7\u09b2\u09cb \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09a4\u09c8\u09b0\u09bf \u09b9\u09ac\u09c7\u0964',
'Device reset':'\u09a1\u09bf\u09ad\u09be\u0987\u09b8 \u09b0\u09bf\u09b8\u09c7\u099f \u09b9\u09af\u09bc\u09c7\u099b\u09c7',
'in app':'\u0985\u09cd\u09af\u09be\u09aa\u09c7',
'by admin':'\u0985\u09cd\u09af\u09be\u09a1\u09ae\u09bf\u09a8 \u09af\u09cb\u0997 \u0995\u09b0\u09c7\u099b\u09c7',
'Free trial':'\u09ab\u09cd\u09b0\u09bf \u099f\u09cd\u09b0\u09be\u09af\u09bc\u09be\u09b2',
'Save notes':'\u09a8\u09cb\u099f \u09b8\u09c7\u09ad \u0995\u09b0\u09c1\u09a8',
'Advanced':'\u0985\u09cd\u09af\u09be\u09a1\u09ad\u09be\u09a8\u09cd\u09b8\u09a1'};
let LANG="en",THEME="";try{LANG=localStorage.getItem("fla.lang")||"en";THEME=localStorage.getItem("fla.theme")||""}catch{}
if(THEME)document.documentElement.setAttribute("data-theme",THEME);
const BNR=[
 [/^([0-9]+)d left$/,m=>m[1]+" \u09a6\u09bf\u09a8 \u09ac\u09be\u0995\u09bf"],
 [/^Expired ([0-9]+)d$/,m=>m[1]+" \u09a6\u09bf\u09a8 \u0986\u0997\u09c7 \u09b6\u09c7\u09b7"],
 [/^[+]([0-9]+)d$/,m=>"+"+m[1]+" \u09a6\u09bf\u09a8"],
 [/^([0-9]+)[/]([0-9]+) devices$/,m=>m[1]+"/"+m[2]+" \u09a1\u09bf\u09ad\u09be\u0987\u09b8"],
 [/^seen (.+)$/,m=>"\u09b8\u09b0\u09cd\u09ac\u09b6\u09c7\u09b7 \u09a6\u09c7\u0996\u09be: "+T1(m[1])],
 [/^(.+) [(]signed up in app[)]$/,m=>m[1]+" (\u0985\u09cd\u09af\u09be\u09aa\u09c7 \u09b8\u09be\u0987\u09a8-\u0986\u09aa \u0995\u09b0\u09be)"],
 [/^New expiry: (.+)$/,m=>"\u09a8\u09a4\u09c1\u09a8 \u09ae\u09c7\u09af\u09bc\u09be\u09a6: "+m[1]],
 [/^Extended to (.+)$/,m=>m[1]+" \u09aa\u09b0\u09cd\u09af\u09a8\u09cd\u09a4 \u09ae\u09c7\u09af\u09bc\u09be\u09a6 \u09ac\u09be\u09a1\u09bc\u09be\u09a8\u09cb \u09b9\u09af\u09bc\u09c7\u099b\u09c7"],
 [/^Logged in as (.+) [(]staff[)][.] You can add and renew shops[.]$/,m=>m[1]+" (\u09b8\u09cd\u099f\u09be\u09ab) \u09b9\u09bf\u09b8\u09c7\u09ac\u09c7 \u09b2\u0997\u0987\u09a8 \u0995\u09b0\u09be \u0986\u099b\u09c7\u0964 \u0986\u09aa\u09a8\u09bf \u09a6\u09cb\u0995\u09be\u09a8 \u09af\u09cb\u0997 \u0993 \u09a8\u09ac\u09be\u09af\u09bc\u09a8 \u0995\u09b0\u09a4\u09c7 \u09aa\u09be\u09b0\u09ac\u09c7\u09a8\u0964"],
 [/^New shops can create their own account in the app and get a free trial[.] Emails are not verified[.] Limits: one trial per phone, ([0-9]+) new accounts per internet address per day, ([0-9]+) per day in total[.]$/,m=>"\u09a8\u09a4\u09c1\u09a8 \u09a6\u09cb\u0995\u09be\u09a8 \u0985\u09cd\u09af\u09be\u09aa \u09a5\u09c7\u0995\u09c7 \u09a8\u09bf\u099c\u09c7\u0987 \u0985\u09cd\u09af\u09be\u0995\u09be\u0989\u09a8\u09cd\u099f \u0996\u09c1\u09b2\u09c7 \u09ab\u09cd\u09b0\u09bf \u099f\u09cd\u09b0\u09be\u09af\u09bc\u09be\u09b2 \u09aa\u09c7\u09a4\u09c7 \u09aa\u09be\u09b0\u09c7\u0964 \u09a8\u09ae\u09cd\u09ac\u09b0 \u09af\u09be\u099a\u09be\u0987 \u0995\u09b0\u09be \u09b9\u09af\u09bc \u09a8\u09be\u0964 \u09b8\u09c0\u09ae\u09be: \u09aa\u09cd\u09b0\u09a4\u09bf \u09ab\u09cb\u09a8\u09c7 \u098f\u0995\u099f\u09bf \u099f\u09cd\u09b0\u09be\u09af\u09bc\u09be\u09b2, \u09aa\u09cd\u09b0\u09a4\u09bf \u0987\u09a8\u09cd\u099f\u09be\u09b0\u09a8\u09c7\u099f \u09a0\u09bf\u0995\u09be\u09a8\u09be \u09a5\u09c7\u0995\u09c7 \u09a6\u09bf\u09a8\u09c7 "+m[1]+"\u099f\u09bf \u09a8\u09a4\u09c1\u09a8 \u0985\u09cd\u09af\u09be\u0995\u09be\u0989\u09a8\u09cd\u099f, \u09ae\u09cb\u099f \u09a6\u09bf\u09a8\u09c7 "+m[2]+"\u099f\u09bf\u0964"],
 [/^Sign-ups in the last 24 hours: ([0-9]+)$/,m=>"\u0997\u09a4 \u09e8\u09ea \u0998\u09a3\u09cd\u099f\u09be\u09af\u09bc \u09b8\u09be\u0987\u09a8-\u0986\u09aa: "+m[1]],
 [/^Staff login: (.+)$/,m=>"\u09b8\u09cd\u099f\u09be\u09ab \u09b2\u0997\u0987\u09a8: "+m[1]],
 [/^(Access token: .+[.]) Last checked (.+)[.]$/,m=>T1(m[1])+" \u09b8\u09b0\u09cd\u09ac\u09b6\u09c7\u09b7 \u09a6\u09c7\u0996\u09be \u09b9\u09af\u09bc\u09c7\u099b\u09c7 "+m[2]+"\u0964"],
 [/^Saved: ([0-9]+) release[(]s[)] found$/,m=>"\u09b8\u09c7\u09ad \u09b9\u09af\u09bc\u09c7\u099b\u09c7: "+m[1]+"\u099f\u09bf \u09b0\u09bf\u09b2\u09bf\u099c \u09aa\u09be\u0993\u09af\u09bc\u09be \u0997\u09c7\u099b\u09c7"],
 [/^Uploaded b([0-9]+)$/,m=>"b"+m[1]+" \u0986\u09aa\u09b2\u09cb\u09a1 \u09b9\u09af\u09bc\u09c7\u099b\u09c7"],
 [/^Uploading\u2026 ([0-9]+)% of (.+)$/,m=>"\u0986\u09aa\u09b2\u09cb\u09a1 \u09b9\u099a\u09cd\u099b\u09c7\u2026 "+m[2]+"-\u098f\u09b0 "+m[1]+"%"],
 [/^Remove this payment of (.+) and take back its ([0-9]+) days[?]$/,m=>m[1]+" \u099f\u09be\u0995\u09be\u09b0 \u098f\u0987 \u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f \u09b8\u09b0\u09bf\u09af\u09bc\u09c7 \u098f\u09b0 "+m[2]+" \u09a6\u09bf\u09a8 \u09ab\u09c7\u09b0\u09a4 \u09a8\u09c7\u09ac\u09c7\u09a8?"],
 [/^Suspend (.+)[?] Their app becomes read-only at next sync[.]$/,m=>m[1]+" \u09b8\u09cd\u09a5\u0997\u09bf\u09a4 \u0995\u09b0\u09ac\u09c7\u09a8? \u09aa\u09b0\u09c7\u09b0 \u09b8\u09bf\u0999\u09cd\u0995\u09c7 \u09a4\u09be\u09a6\u09c7\u09b0 \u0985\u09cd\u09af\u09be\u09aa \u09b6\u09c1\u09a7\u09c1 \u09a6\u09c7\u0996\u09be\u09b0 \u09ae\u09cb\u09a1\u09c7 \u099a\u09b2\u09c7 \u09af\u09be\u09ac\u09c7\u0964"],
 [/^Set a new password for (.+)[?] The old password stops working [(]devices already logged in keep working[)][.]$/,m=>m[1]+"-\u098f\u09b0 \u09a8\u09a4\u09c1\u09a8 \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u09a6\u09c7\u09ac\u09c7\u09a8? \u09aa\u09c1\u09b0\u09cb\u09a8\u09cb \u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1 \u0986\u09b0 \u0995\u09be\u099c \u0995\u09b0\u09ac\u09c7 \u09a8\u09be (\u0986\u0997\u09c7 \u09a5\u09c7\u0995\u09c7 \u09b2\u0997\u0987\u09a8 \u0995\u09b0\u09be \u09a1\u09bf\u09ad\u09be\u0987\u09b8 \u099a\u09b2\u09ac\u09c7)\u0964"],
 [/^Build ([0-9]+) already exists[.] Replace it[?]$/,m=>"\u09ac\u09bf\u09b2\u09cd\u09a1 "+m[1]+" \u0986\u0997\u09c7 \u09a5\u09c7\u0995\u09c7\u0987 \u0986\u099b\u09c7\u0964 \u09ac\u09a6\u09b2\u09c7 \u09a6\u09c7\u09ac\u09c7\u09a8?"],
 [/^Build ([0-9]+) is lower than the live build ([0-9]+)[.] Phones only update to a higher build[.] Upload anyway[?]$/,m=>"\u09ac\u09bf\u09b2\u09cd\u09a1 "+m[1]+" \u099a\u09be\u09b2\u09c1 \u09ac\u09bf\u09b2\u09cd\u09a1 "+m[2]+"-\u098f\u09b0 \u099a\u09c7\u09af\u09bc\u09c7 \u099b\u09cb\u099f\u0964 \u09ab\u09cb\u09a8 \u09b6\u09c1\u09a7\u09c1 \u09ac\u09a1\u09bc \u09ac\u09bf\u09b2\u09cd\u09a1\u09c7 \u0986\u09aa\u09a1\u09c7\u099f \u09b9\u09af\u09bc\u0964 \u09a4\u09ac\u09c1\u0993 \u0986\u09aa\u09b2\u09cb\u09a1 \u0995\u09b0\u09ac\u09c7\u09a8?"],
 [/^Delete build ([0-9]+) from the server[?]$/,m=>"\u09b8\u09be\u09b0\u09cd\u09ad\u09be\u09b0 \u09a5\u09c7\u0995\u09c7 \u09ac\u09bf\u09b2\u09cd\u09a1 "+m[1]+" \u09ae\u09c1\u099b\u09ac\u09c7\u09a8?"],
 [/^[+]([0-9]+) days, ([0-9]+) taka (.*)$/,m=>"+"+m[1]+" \u09a6\u09bf\u09a8, \u09f3"+m[2]+" "+T1(m[3])],
 [/^plan (basic|standard|pro) to (basic|standard|pro)$/,m=>"\u09aa\u09cd\u09b2\u09cd\u09af\u09be\u09a8 "+T1(m[1])+" \u09a5\u09c7\u0995\u09c7 "+T1(m[2])],
 [/^expiry set to (.+)$/,m=>"\u09ae\u09c7\u09af\u09bc\u09be\u09a6 \u09a0\u09bf\u0995 \u0995\u09b0\u09be \u09b9\u09af\u09bc\u09c7\u099b\u09c7: "+m[1]],
 [/^mobile number changed to (.+)$/,m=>"\u09ae\u09cb\u09ac\u09be\u0987\u09b2 \u09a8\u09ae\u09cd\u09ac\u09b0 \u09ac\u09a6\u09b2\u09c7 "+m[1]],
 [/^devices ([0-9]+) to ([0-9]+)$/,m=>"\u09a1\u09bf\u09ad\u09be\u0987\u09b8 "+m[1]+" \u09a5\u09c7\u0995\u09c7 "+m[2]],
 [/^renamed from (.+)$/,m=>"\u0986\u0997\u09c7\u09b0 \u09a8\u09be\u09ae: "+m[1]],
 [/^([0-9]+) days trial$/,m=>m[1]+" \u09a6\u09bf\u09a8\u09c7\u09b0 \u099f\u09cd\u09b0\u09be\u09af\u09bc\u09be\u09b2"],
 [/^([0-9]+) days$/,m=>m[1]+" \u09a6\u09bf\u09a8"],
 [/^([0-9]+) taka$/,m=>"\u09f3"+m[1]],
 [/^([0-9]+) days [(]days taken back[)]$/,m=>m[1]+" \u09a6\u09bf\u09a8 (\u09a6\u09bf\u09a8 \u09ab\u09c7\u09b0\u09a4 \u09a8\u09c7\u0993\u09af\u09bc\u09be \u09b9\u09af\u09bc\u09c7\u099b\u09c7)"],
 [/^(.*); ([0-9]+) payments, ([0-9]+) taka removed$/,m=>m[1]+"; "+m[2]+"\u099f\u09bf \u09aa\u09c7\u09ae\u09c7\u09a8\u09cd\u099f, \u09f3"+m[3]+" \u09ae\u09c1\u099b\u09c7 \u0997\u09c7\u099b\u09c7"],
 [/^Reset the device for (.+)[?] The owner can then log in on a new phone[.]$/,m=>m[1]+"-\u098f\u09b0 \u09a1\u09bf\u09ad\u09be\u0987\u09b8 \u09b0\u09bf\u09b8\u09c7\u099f \u0995\u09b0\u09ac\u09c7\u09a8? \u09ae\u09be\u09b2\u09bf\u0995 \u09a4\u0996\u09a8 \u09a8\u09a4\u09c1\u09a8 \u09ab\u09cb\u09a8\u09c7 \u09b2\u0997\u0987\u09a8 \u0995\u09b0\u09a4\u09c7 \u09aa\u09be\u09b0\u09ac\u09c7\u09a8\u0964"],
 [/^(.+) [(]([0-9]+)[)]$/,m=>T1(m[1])+" ("+m[2]+")"]
];
const MON={Jan:"\u099c\u09be\u09a8\u09c1\u09af\u09bc\u09be\u09b0\u09bf",Feb:"\u09ab\u09c7\u09ac\u09cd\u09b0\u09c1\u09af\u09bc\u09be\u09b0\u09bf",Mar:"\u09ae\u09be\u09b0\u09cd\u099a",Apr:"\u098f\u09aa\u09cd\u09b0\u09bf\u09b2",May:"\u09ae\u09c7",Jun:"\u099c\u09c1\u09a8",Jul:"\u099c\u09c1\u09b2\u09be\u0987",Aug:"\u0986\u0997\u09b8\u09cd\u099f",Sep:"\u09b8\u09c7\u09aa\u09cd\u099f\u09c7\u09ae\u09cd\u09ac\u09b0",Oct:"\u0985\u0995\u09cd\u099f\u09cb\u09ac\u09b0",Nov:"\u09a8\u09ad\u09c7\u09ae\u09cd\u09ac\u09b0",Dec:"\u09a1\u09bf\u09b8\u09c7\u09ae\u09cd\u09ac\u09b0"};
const D=s=>s.replace(/([0-9]) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?=[ ,.]|$)/g,(a,d,m)=>d+" "+MON[m]);
function T1(k){
  if(Object.prototype.hasOwnProperty.call(BN,k))return BN[k];
  for(const r of BNR){const m=r[0].exec(k);if(m)return r[1](m)}
  if(k.indexOf("\u00b7 ")===0)return "\u00b7 "+T1(k.slice(2));
  if(k.indexOf(" \u00b7 ")>0)return k.split(" \u00b7 ").map(T1).join(" \u00b7 ");
  if(k.indexOf(", ")>0){const a=k.split(", "),b=a.map(T1);if(b.some((x,i)=>x!==a[i]))return b.join(", ")}
  return k;
}
function T(s){if(LANG!=="bn"||s==null)return s;s=String(s);const k=s.trim();if(!k)return s;const r=D(T1(k));return r===k?s:s.split(k).join(r)}
function tr(root){
  if(LANG!=="bn")return;
  root.querySelectorAll("option:not([value])").forEach(o=>o.setAttribute("value",o.textContent));
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),L=[];let n;
  while((n=w.nextNode()))L.push(n);
  L.forEach(x=>{const p=x.parentNode;if(!p)return;const pn=p.nodeName;if(pn==="SCRIPT"||pn==="STYLE"||pn==="TEXTAREA")return;if(p.classList&&p.classList.contains("secret"))return;const v=T(x.nodeValue);if(v!==x.nodeValue)x.nodeValue=v});
  root.querySelectorAll("[placeholder]").forEach(e=>{const a=e.getAttribute("placeholder"),v=T(a);if(v!==a)e.setAttribute("placeholder",v)});
}
const OBS=new MutationObserver(()=>{OBS.disconnect();tr(document.body);OBS.observe(document.body,{childList:true,subtree:true,characterData:true})});
const _confirm=window.confirm.bind(window);window.confirm=m=>_confirm(T(m));
function isDark(){return THEME?THEME==="dark":!!(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)}
function topBar(){
  $("#lg").textContent=LANG==="bn"?"English":"\u09ac\u09be\u0982\u09b2\u09be";
  $("#th").textContent=isDark()?"Light":"Dark";
  $("#lg").onclick=()=>{try{localStorage.setItem("fla.lang",LANG==="bn"?"en":"bn")}catch{}location.reload()};
  $("#th").onclick=()=>{THEME=isDark()?"light":"dark";document.documentElement.setAttribute("data-theme",THEME);try{localStorage.setItem("fla.theme",THEME)}catch{}$("#th").textContent=isDark()?"Light":"Dark"};
}

function toast(m){const t=$("#toast");t.textContent=m;t.style.display="block";clearTimeout(t._h);t._h=setTimeout(()=>t.style.display="none",2500)}
async function api(path,body){
  const r=await fetch("/admin/api"+path,{method:body?"POST":"GET",headers:{"authorization":"Bearer "+TOKEN,"content-type":"application/json"},body:body?JSON.stringify(body):undefined});
  const j=await r.json().catch(()=>({}));
  if(r.status===401){logout();throw new Error("Wrong username or password")}
  if(!r.ok)throw new Error(j.error||("Error "+r.status));return j;
}
function status(s,now){
  if(s.suspended)return['c-bad','Suspended'];
  const d=Math.ceil((s.valid_until-now)/DAY);
  if(d<0)return['c-bad','Expired '+(-d)+'d'];
  if(d<=7)return['c-warn',d+'d left'];
  return['c-ok',d+'d left'];
}
function copy(t){navigator.clipboard&&navigator.clipboard.writeText(t).then(()=>toast("Copied"),()=>{})}
function logout(){TOKEN="";try{localStorage.removeItem("fla.t")}catch{}login()}
$("#logout").onclick=logout;

async function login(){
  $("#logout").style.display="none";
  let st={};try{st=await (await fetch("/admin/api/state")).json()}catch{}
  if(st.needsSetup){
    $("#app").innerHTML='<div class="card" style="max-width:380px;margin:40px auto"><h2>Create your admin password</h2><p class="muted">First time setup. Choose a long password and save it somewhere safe. Anyone with it controls all subscriptions.</p><form id="sf"><label>New password (10+ characters)<input type="password" name="p" required minlength="10" autocomplete="new-password"></label><label>Repeat password<input type="password" name="q" required autocomplete="new-password"></label><div class="err" id="se"></div><button class="p" style="width:100%">Save and log in</button></form></div>';
    $("#sf").onsubmit=async e=>{e.preventDefault();const f=e.target;if(f.p.value!==f.q.value){$("#se").textContent="The two passwords are different";return}
      const r=await fetch("/admin/api/setup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:f.p.value})});const j=await r.json().catch(()=>({}));
      if(!r.ok){$("#se").textContent=j.error||"Error";return}
      TOKEN=f.p.value;try{localStorage.setItem("fla.t",TOKEN)}catch{};start()};
    return;
  }
  $("#app").innerHTML='<div class="card" style="max-width:380px;margin:40px auto"><h2>Admin login</h2><form id="lf"><label>Staff username (leave empty if you are the owner)<input name="u" autocapitalize="none" autocomplete="username"></label><label>Password<input type="password" name="p" required autocomplete="current-password"></label><div class="err" id="le"></div><button class="p" style="width:100%">Log in</button></form></div>';
  $("#lf").onsubmit=async e=>{e.preventDefault();const u=e.target.u.value.trim().toLowerCase();TOKEN=(u?"staff:"+u+":":"")+e.target.p.value;try{await api("/me");try{localStorage.setItem("fla.t",TOKEN)}catch{};start()}catch(x){$("#le").textContent=x.message}};
}

async function appConfig(){
  let c;try{c=await api("/config")}catch(e){toast(e.message);return}
  $("#app").innerHTML='<div class="actions" style="margin:0 0 10px"><button id="hm">\u2190 Settings</button></div><div class="card"><h2>Values for the app</h2><p class="muted">Put these two values in the FaceLedger app config before building the APK.</p>'+
   '<div class="muted">serverUrl</div><div class="secret" style="font-size:14px">'+esc(c.serverUrl)+'</div><div class="muted">licencePublicKey</div><div class="secret" style="font-size:14px">'+esc(c.licencePublicKey)+'</div>'+
   '<div class="actions"><button class="p" id="cc">Copy both</button></div>'+(c.storage?'':'<p class="err">Update storage is not connected yet: add an R2 bucket binding named APK to this Worker to upload APKs.</p>')+'</div>';
  $("#hm").onclick=settings;$("#cc").onclick=()=>copy("serverUrl: "+c.serverUrl+"\\nlicencePublicKey: "+c.licencePublicKey);
}

async function signupCfg(){
  let c;try{c=await api("/signup")}catch(e){toast(e.message);return}
  $("#app").innerHTML='<div class="actions" style="margin:0 0 10px"><button id="hm">\u2190 Settings</button></div><div class="card" style="max-width:460px"><h2>Sign-up in the app</h2><p class="muted">New shops can create their own account in the app and get a free trial. Emails are not verified. Limits: one trial per phone, '+c.perIp+' new accounts per internet address per day, '+c.perDay+' per day in total.</p><form id="sf2">'+
   '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="on" style="width:auto"'+(c.on?' checked':'')+'> Allow new shops to sign up</label>'+
   '<div class="row"><label>Free trial (days)<input name="days" type="number" min="1" max="365" value="'+c.days+'"></label><label>Plan during trial<select name="plan">'+["basic","standard","pro"].map(p=>'<option'+(p===c.plan?' selected':'')+'>'+p+'</option>').join("")+'</select></label></div>'+
   '<div class="actions"><button class="p">Save</button></div></form><p class="muted">Sign-ups in the last 24 hours: '+c.last24h+'</p></div>';
  $("#hm").onclick=settings;
  $("#sf2").onsubmit=async e=>{e.preventDefault();const f=e.target;try{await api("/signup",{on:f.on.checked,days:+f.days.value,plan:f.plan.value});toast("Saved");signupCfg()}catch(x){toast(x.message)}};
}

function adminPassword(){
  $("#app").innerHTML='<div class="actions" style="margin:0 0 10px"><button id="hm">\u2190 Settings</button></div><div class="card" style="max-width:420px"><h2>Change admin password</h2><form id="pf"><label>Current password<input type="password" name="c" required autocomplete="current-password"></label><label>New password (10+ characters)<input type="password" name="p" required minlength="10" autocomplete="new-password"></label><label>Repeat new password<input type="password" name="q" required autocomplete="new-password"></label><div class="err" id="pe"></div><button class="p">Change password</button></form><p class="muted">Save the new password somewhere safe. There is no "forgot password" for the admin page.</p></div>';
  $("#hm").onclick=settings;
  $("#pf").onsubmit=async e=>{e.preventDefault();const f=e.target,er=$("#pe");er.textContent="";
    if(f.c.value!==TOKEN){er.textContent="The current password is wrong";return}
    if(f.p.value!==f.q.value){er.textContent="The two new passwords are different";return}
    if(f.p.value===f.c.value){er.textContent="The new password is the same as the current one";return}
    try{await api("/password",{newPassword:f.p.value});TOKEN=f.p.value;try{localStorage.setItem("fla.t",TOKEN)}catch{};toast("Admin password changed");home()}catch(x){er.textContent=x.message}};
}

let ME={role:"owner",name:""},PR=null,FILTER="all",SORT="expiry";
const tk=n=>"\u09f3"+Number(n||0).toLocaleString("en-US");
const NL=String.fromCharCode(10);
async function start(){
  try{ME=await api("/me");PR=await api("/prices")}catch(e){return}
  home();
}
const ph=p=>p?String(p).replace("+88",""):"";
function waNumber(p){let n=String(p||"").replace(/[^0-9]/g,"");if(n.charAt(0)==="0")n="880"+n.slice(1);return n}
function remindText(s,now){
  const days=Math.ceil((s.valid_until-now)/DAY);
  return String(PR&&PR.remind||"").split("{shop}").join(s.name).split("{date}").join(fmt(s.valid_until)).split("{days}").join(String(days));
}
function remindLink(s,now){const n=waNumber(s.phone);return n.length>=8?"https://wa.me/"+n+"?text="+encodeURIComponent(remindText(s,now)):""}
async function download(path){
  try{const r=await fetch("/admin/api"+path,{headers:{authorization:"Bearer "+TOKEN}});if(!r.ok)throw new Error("Download failed");
    const b=await r.blob(),m=/filename="([^"]+)"/.exec(r.headers.get("content-disposition")||""),a=document.createElement("a");
    a.href=URL.createObjectURL(b);a.download=m?m[1]:"export.csv";document.body.appendChild(a);a.click();a.remove();toast("Downloaded")}catch(e){toast(e.message)}
}
function showSecret(title,note,pairs,msg,back){
  $("#app").innerHTML='<div class="card"><h2>'+esc(title)+'</h2><p class="muted">'+esc(note)+'</p>'+pairs.map(p=>'<div class="muted">'+esc(p[0])+'</div><div class="secret" style="font-size:16px">'+esc(p[1])+'</div>').join("")+'<div class="actions"><button class="p" id="cp">Copy message</button><button id="bk">Done</button></div></div>';
  $("#cp").onclick=()=>copy(msg);$("#bk").onclick=back;
}

const BNN="\u09e6\u09e7\u09e8\u09e9\u09ea\u09eb\u09ec\u09ed\u09ee\u09ef";
const bd=s=>LANG==="bn"?String(s==null?"":s).replace(/[0-9]/g,c=>BNN.charAt(+c)):String(s==null?"":s);
const L=k=>LANG==="bn"&&Object.prototype.hasOwnProperty.call(BN,k)?BN[k]:k;
const cap=p=>String(p||"").charAt(0).toUpperCase()+String(p||"").slice(1);
const money=n=>"\u09f3"+bd(Math.round(+n||0));
const fmtD=t=>t?(LANG==="bn"?bd(D(fmt(t))):fmt(t)):"\u2014";
const fmtTD=t=>t?(LANG==="bn"?bd(D(fmtT(t))):fmtT(t)):L("never");
const kindOf=(s,now)=>s.suspended?"suspended":s.valid_until<now?"expired":s.valid_until-now<=7*DAY?"expiring":"active";
const DOT={active:"d-ok",expiring:"d-warn",expired:"d-bad",suspended:"d-grey"};
function pill(s,now){if(s.suspended)return["c-bad",L("Suspended")];const d=Math.ceil((s.valid_until-now)/DAY);
  if(d<0)return["c-bad",LANG==="bn"?bd(-d)+" \u09a6\u09bf\u09a8 \u09b6\u09c7\u09b7":"Expired "+(-d)+"d"];
  if(d<=7)return["c-warn",LANG==="bn"?bd(d)+" \u09a6\u09bf\u09a8 \u09ac\u09be\u0995\u09bf":d+"d left"];
  return["c-ok",LANG==="bn"?bd(d)+" \u09a6\u09bf\u09a8 \u09ac\u09be\u0995\u09bf":d+"d left"];}
const planPrice=(plan,per)=>PR&&PR.prices&&PR.prices[plan]?(+PR.prices[plan][per]||0):0;
const telHref=p=>p?"tel:"+String(p):"";
function closeSheet(){document.querySelectorAll(".sheet-bg").forEach(x=>x.remove())}
function sheetOpen(html){closeSheet();const w=document.createElement("div");w.className="sheet-bg";w.innerHTML='<div class="sheet">'+html+'</div>';w.onclick=e=>{if(e.target===w)closeSheet()};document.body.appendChild(w);if(LANG==="bn")tr(w);return w.firstChild}

function openRenew(s,after){
  const now=Date.now(),left=Math.ceil((s.valid_until-now)/DAY),base=Math.max(now,s.valid_until);
  const head=LANG==="bn"?(left>=0?"\u09ae\u09c7\u09af\u09bc\u09be\u09a6 \u09ac\u09be\u0995\u09bf "+bd(left)+" \u09a6\u09bf\u09a8 \u00b7 "+fmtD(s.valid_until):bd(-left)+" \u09a6\u09bf\u09a8 \u0986\u0997\u09c7 \u09ae\u09c7\u09af\u09bc\u09be\u09a6 \u09b6\u09c7\u09b7"):(left>=0?"Expires in "+left+" days \u00b7 "+fmt(s.valid_until):"Expired "+(-left)+" days ago");
  const OPT=[[1,30],[3,90],[6,180],[12,365]];let days=30;
  const mlab=n=>LANG==="bn"?"+"+bd(n)+" \u09ae\u09be\u09b8":"+"+n+(n===1?" month":" months");
  const opts=OPT.map(o=>'<button type="button" class="opt-t" data-mn="'+o[0]+'" data-dy="'+o[1]+'">'+mlab(o[0])+'</button>').join("");
  const w=sheetOpen('<h3>'+L("Renew")+' \u2014 '+esc(s.name)+'</h3><p class="muted">'+esc(head)+'</p>'+
    '<label>'+L("Add time")+'</label><div class="optrow">'+opts+'</div>'+
    '<div class="goodbox" id="nx"></div>'+
    '<label>'+L("Amount received")+' (\u09f3)<input id="amt" type="number" min="0" inputmode="numeric"></label>'+
    '<div class="row2"><label>'+L("Method")+'<select id="mth"><option>bkash</option><option>nagad</option><option>rocket</option><option>cash</option><option>bank</option><option>free</option></select></label></div>'+
    '<div class="actions"><button id="rcx">'+L("Cancel")+'</button><button class="p" id="rsave"></button></div>');
  const lab=()=>{w.querySelector("#rsave").textContent=L("Save & record")+" \u09f3"+bd(Math.round(+w.querySelector("#amt").value||0))};
  const sel=mn=>{days={1:30,3:90,6:180,12:365}[mn];
    w.querySelectorAll(".opt-t").forEach(b=>b.classList.toggle("on",+b.dataset.mn===mn));
    w.querySelector("#nx").textContent=L("New expiry")+": "+fmtD(base+days*DAY);
    const pr=planPrice(s.plan,days);if(pr)w.querySelector("#amt").value=pr;lab()};
  w.querySelectorAll(".opt-t").forEach(b=>b.onclick=()=>sel(+b.dataset.mn));
  w.querySelector("#amt").oninput=lab;w.querySelector("#rcx").onclick=closeSheet;
  w.querySelector("#rsave").onclick=async()=>{try{await api("/shops/"+s.id+"/extend",{days:days,amount:+w.querySelector("#amt").value||0,method:w.querySelector("#mth").value,ref:""});closeSheet();toast(L("Saved"));after&&after()}catch(x){toast(x.message)}};
  sel(1);
}
function moreMenu(s,after){
  const own=ME.role==="owner";
  let b='<h3>'+esc(s.name)+'</h3><button class="opt" id="m_open">'+L("Open shop")+'</button>';
  if(own)b+='<button class="opt" id="m_pw">'+L("Reset password")+'</button><button class="opt" id="m_sus">'+(s.suspended?L("Reactivate"):L("Suspend"))+'</button><button class="opt" id="m_dev">'+L("Reset device")+'</button><button class="opt" id="m_plan">'+L("Change plan")+'</button>';
  b+='<div class="actions"><button id="m_x">'+L("Cancel")+'</button></div>';
  const w=sheetOpen(b);
  w.querySelector("#m_open").onclick=()=>{closeSheet();shop(s.id)};w.querySelector("#m_x").onclick=closeSheet;
  if(own){w.querySelector("#m_pw").onclick=()=>resetPwFlow(s,after);w.querySelector("#m_sus").onclick=()=>suspendFlow(s,after);w.querySelector("#m_dev").onclick=()=>resetDeviceFlow(s,after);w.querySelector("#m_plan").onclick=()=>changePlanFlow(s,after)}
}
function resetPwFlow(s,after){
  if(!s.phone){toast(L("Add a mobile number first, then Save"));return}
  const w=sheetOpen('<h3>'+L("Reset password")+'</h3><p class="muted">'+esc(s.name)+'</p>'+
    '<label>'+L("New password (6+ characters)")+'<input id="rp" autocomplete="off"></label>'+
    '<p class="muted">'+L("Leave empty to make a random one.")+'</p>'+
    '<div class="actions"><button id="rx">'+L("Cancel")+'</button><button class="p" id="rg">'+L("Reset password")+'</button></div>');
  w.querySelector("#rx").onclick=closeSheet;
  w.querySelector("#rg").onclick=async()=>{const np=w.querySelector("#rp").value.trim();if(np&&np.length<6){toast(L("The password needs at least 6 characters"));return}
    try{const r=await api("/shops/"+s.id+"/reset-password",np?{password:np}:{});closeSheet();showKey(s,r.password)}catch(x){toast(x.message)}};
}
async function suspendFlow(s,after){
  if(!s.suspended&&!confirm("Suspend "+s.name+"? Their app becomes read-only at next sync."))return;
  try{await api("/shops/"+s.id+"/update",{suspended:!s.suspended});closeSheet();toast(L("Saved"));after&&after()}catch(x){toast(x.message)}
}
async function resetDeviceFlow(s,after){
  if(!confirm("Reset the device for "+s.name+"? The owner can then log in on a new phone."))return;
  try{await api("/shops/"+s.id+"/reset-device",{});closeSheet();toast(L("Device reset"));after&&after()}catch(x){toast(x.message)}
}
function changePlanFlow(s,after){
  const w=sheetOpen('<h3>'+L("Change plan")+'</h3><p class="muted">'+esc(s.name)+'</p>'+
    '<label>'+L("Plan")+'<select id="cpl">'+["basic","standard","pro"].map(p=>'<option value="'+p+'"'+(p===s.plan?" selected":"")+'>'+L(cap(p))+'</option>').join("")+'</select></label>'+
    '<div class="muted" id="cpp" style="margin-bottom:8px"></div>'+
    '<div class="actions"><button id="cx">'+L("Cancel")+'</button><button class="p" id="cg">'+L("Save")+'</button></div>');
  const showp=()=>{const pr=planPrice(w.querySelector("#cpl").value,30);w.querySelector("#cpp").textContent=pr?money(pr)+" / "+L("month"):""};
  w.querySelector("#cpl").onchange=showp;showp();w.querySelector("#cx").onclick=closeSheet;
  w.querySelector("#cg").onclick=async()=>{const pl=w.querySelector("#cpl").value;try{if(pl!==s.plan)await api("/shops/"+s.id+"/update",{plan:pl});closeSheet();toast(L("Saved"));after&&after()}catch(x){toast(x.message)}};
}

let PERIOD="";
async function home(){
  $("#logout").style.display="";closeSheet();
  $("#app").innerHTML='<p class="muted">'+L("Loading\u2026")+'</p>';
  let d,db;try{d=await api("/shops");db=await api("/dashboard")}catch(e){$("#app").innerHTML='<div class="err">'+esc(e.message)+'</div>';return}
  const now=d.now,S=d.shops,c=db.counts,own=ME.role==="owner",inc=db.income,inApp=S.filter(s=>s.source==="signup").length;
  const tiles=[];
  if(own&&inc){tiles.push('<button class="tile" data-p="month"><b>'+money(inc.month)+'</b><span>'+L("This month")+'</span></button>');
    tiles.push('<button class="tile" data-p="today"><b>'+money(inc.today)+'</b><span>'+L("Today")+'</span></button>')}
  tiles.push('<button class="tile" data-c="active"><b>'+bd(c.active)+'</b><span>'+L("Active")+'</span></button>');
  tiles.push('<button class="tile amber" data-c="expiring"><b>'+bd(c.expiring)+'</b><span>'+L("Expiring \u22647d")+'</span></button>');
  const F=[["all","All",c.total],["active","Active",c.active],["expiring","Expiring \u22647d",c.expiring],["expired","Expired",c.expired],["suspended","Suspended",c.suspended],["signup","In app",inApp]];
  const staffNote=LANG==="bn"?(esc(ME.name)+" (\u09b8\u09cd\u099f\u09be\u09ab) \u09b9\u09bf\u09b8\u09c7\u09ac\u09c7 \u09b2\u0997\u0987\u09a8 \u0995\u09b0\u09be \u0986\u099b\u09c7\u0964"):("Logged in as "+esc(ME.name)+" (staff).");
  $("#app").innerHTML=
   '<div class="tiles">'+tiles.join("")+'</div>'+
   '<div class="card"><div class="srch"><input id="q" placeholder="'+L("Search shop, owner or number")+'"><button class="p" id="new">'+L("New shop")+'</button></div>'+
   '<div class="chips" id="fl">'+F.map(f=>'<button type="button" data-f="'+f[0]+'">'+L(f[1]==="Expiring \u22647d"?"Expiring":f[1])+' <i>'+bd(f[2])+'</i></button>').join("")+'</div>'+
   '<div class="sortline">'+L("Sort by")+': <select id="so"><option value="expiry">'+L("Expiry date (soonest first)")+'</option><option value="new">'+L("Newest first")+'</option><option value="name">'+L("Name")+'</option><option value="seen">'+L("Last seen")+'</option></select></div>'+
   '<div id="list"></div></div>'+
   (own?'<div class="actions"><button id="set">'+L("Settings and tools")+'</button><button id="usg">'+L("Usage")+'</button></div>':'<p class="muted">'+staffNote+'</p>');
  $("#so").value=SORT;
  const draw=()=>{const q=$("#q").value.toLowerCase();
    document.querySelectorAll("#fl button").forEach(b=>{b.classList.toggle("on",!PERIOD&&b.dataset.f===FILTER);if(b.dataset.f==="expiring")b.classList.toggle("amberchip",c.expiring>0)});
    document.querySelectorAll(".tile").forEach(t=>t.classList.toggle("on",!!((t.dataset.p&&t.dataset.p===PERIOD)||(!PERIOD&&t.dataset.c&&t.dataset.c===FILTER))));
    let LS=S.filter(s=>!q||(s.name+" "+(s.owner_name||"")+" "+(s.phone||"")).toLowerCase().includes(q));
    if(PERIOD==="month")LS=LS.filter(s=>(s.paid_m||0)>0);
    else if(PERIOD==="today")LS=LS.filter(s=>(s.paid_d||0)>0);
    else LS=LS.filter(s=>FILTER==="all"||(FILTER==="signup"?s.source==="signup":kindOf(s,now)===FILTER));
    const by={expiry:(a,b)=>a.valid_until-b.valid_until,new:(a,b)=>b.created_at-a.created_at,name:(a,b)=>a.name.localeCompare(b.name),seen:(a,b)=>(b.last_seen||0)-(a.last_seen||0)};
    if(PERIOD){const kk=PERIOD==="month"?"paid_m":"paid_d";LS=LS.slice().sort((a,b)=>(b[kk]||0)-(a[kk]||0))}else LS=LS.slice().sort(by[SORT]||by.expiry);
    $("#list").innerHTML=LS.length?LS.map(s=>{const k=kindOf(s,now),pr=pill(s,now);
      const right=PERIOD?('<span class="chip c-ok">'+money(PERIOD==="month"?s.paid_m:s.paid_d)+'</span>'):('<span class="chip '+pr[0]+'">'+esc(pr[1])+'</span>');
      const meta=esc(ph(s.phone)||L("no number"))+(s.owner_name?" \u00b7 "+esc(s.owner_name):"")+" \u00b7 "+L(cap(s.plan))+" \u00b7 "+bd(s.devices)+"/"+bd(s.max_devices)+" "+L("Devices")+" \u00b7 "+esc(fmtTD(s.last_seen));
      const call=s.phone?'<a class="callw" href="'+esc(telHref(s.phone))+'"><button type="button" class="rnd" title="'+L("Call")+'">\u260e</button></a>':"";
      return '<div class="item"><div class="shop" data-id="'+esc(s.id)+'"><span class="dot '+DOT[k]+'"></span><div class="n"><div class="nm">'+esc(s.name)+'</div><div class="muted meta">'+meta+'</div></div>'+right+'</div>'+
        '<div class="abar"><button class="ren" data-id="'+esc(s.id)+'">'+L("Renew")+'</button>'+call+'<button type="button" class="rnd more" data-id="'+esc(s.id)+'">\u22ef</button></div></div>'}).join(""):'<p class="muted">'+L("No shops here.")+'</p>';
    document.querySelectorAll(".item .shop").forEach(el=>el.onclick=()=>shop(el.dataset.id));
    document.querySelectorAll(".ren").forEach(b=>b.onclick=()=>openRenew(S.find(x=>x.id===b.dataset.id),home));
    document.querySelectorAll(".more").forEach(b=>b.onclick=()=>moreMenu(S.find(x=>x.id===b.dataset.id),home));
  };
  $("#q").oninput=draw;$("#so").onchange=()=>{SORT=$("#so").value;PERIOD="";draw()};
  document.querySelectorAll("#fl button").forEach(b=>b.onclick=()=>{FILTER=b.dataset.f;PERIOD="";draw()});
  document.querySelectorAll(".tile").forEach(t=>t.onclick=()=>{if(t.dataset.p){PERIOD=PERIOD===t.dataset.p?"":t.dataset.p}else{FILTER=t.dataset.c;PERIOD=""}draw()});
  draw();$("#new").onclick=newShop;if($("#set"))$("#set").onclick=settings;if($("#usg"))$("#usg").onclick=usagePage;
}

const EVN={app_open:"App opened (once per phone per day)",sale_done:"Sales",baki_collected:"Baki collected",customer_added:"Customers added",product_added:"Products added",camera_on:"Camera used",backup_done:"Backups",restore_done:"Restores"};
const EVD={"mode=cash":"cash","mode=baki":"baki","by=amount":"by amount","by=items":"by items","part=yes":"part","part=no":"full","has_name=yes":"with name","has_name=no":"no name","has_photo=yes":"with photo","has_photo=no":"no photo","via=type":"typed","via=scan":"scanned","where=cloud":"online","where=file":"file"};
async function usagePage(){
  let u;try{u=await api("/usage")}catch(e){toast(e.message);return}
  const max=Math.max(1,...u.days.map(d=>d.n)),dl=d=>fmtD(Date.parse(d+"T06:00:00Z")).split(" ").slice(0,2).join(" ");
  const num=r=>'<td class="r">'+bd(r.d1)+'</td><td class="r">'+bd(r.d7)+'</td><td class="r">'+bd(r.d30)+'</td>',hd=a=>'<tr><th>'+L(a)+'</th><th class="r">'+L("Today")+'</th><th class="r">'+L("7 days")+'</th><th class="r">'+L("30 days")+'</th></tr>';
  const add=l=>l.reduce((a,r)=>({d1:a.d1+r.d1,d7:a.d7+r.d7,d30:a.d30+r.d30}),{d1:0,d7:0,d30:0});
  const ev=u.names.map(k=>{const l=u.events.filter(r=>r.event===k).sort((a,b)=>b.d30-a.d30);
    return '<tr><td><b>'+L(EVN[k]||k)+'</b></td>'+num(add(l))+'</tr>'+l.filter(r=>r.detail).map(r=>'<tr><td class="muted">\u2003'+esc(r.detail.split(",").map(x=>L(EVD[x]||x)).join(", "))+'</td>'+num(r)+'</tr>').join("")}).join("");
  const bs=[...new Set(u.builds.map(r=>r.build))].sort((a,b)=>b-a),bv=bs.map(b=>{const l=u.builds.filter(r=>r.build===b);
    return '<tr><td><b>b'+esc(b)+'</b></td>'+num(add(l.filter(r=>r.event==="app_open")))+'</tr><tr><td class="muted">\u2003'+L("Sales")+'</td>'+num(add(l.filter(r=>r.event==="sale_done")))+'</tr>'}).join("");
  const none='<p class="muted">'+L("Nothing yet.")+'</p>';
  $("#app").innerHTML='<div class="actions" style="margin:0 0 10px"><button id="hm">'+L("\u2190 All shops")+'</button></div>'+
   '<div class="card"><h2>'+L("Usage")+'</h2><p class="muted">'+L("Only from phones whose owner said yes. Totals only: no shop, phone or person is kept.")+'</p>'+
   '<h3>'+L("Phones that opened the app per day, last 30 days")+'</h3><div class="bars">'+u.days.map(d=>'<div title="'+esc(dl(d.day))+': '+d.n+'">'+(d.n?bd(d.n):"")+'<i style="height:'+Math.round(d.n/max*85)+'%"></i></div>').join("")+'</div><div class="axis muted"><span>'+esc(dl(u.days[0].day))+'</span><span>'+esc(dl(u.today))+'</span></div></div>'+
   '<div class="card"><h2>'+L("What is used")+'</h2>'+(u.events.length?'<table>'+hd("Event")+ev+'</table>':none)+'</div>'+
   '<div class="card"><h2>'+L("By version")+'</h2>'+(bs.length?'<table>'+hd("Version")+bv+'</table>':none)+'</div>'+
   '<div class="card"><h2>'+L("Crashes, newest first")+'</h2>'+(u.crashes.length?'<table><tr><th>'+L("Date")+'</th><th>'+L("What and where")+'</th><th class="r">'+L("Times")+'</th></tr>'+u.crashes.map(c=>'<tr><td>'+esc(dl(c.day))+'<div class="muted">b'+esc(c.build)+(c.android?' \u00b7 Android '+esc(c.android):'')+'</div></td><td class="mono">'+(c.kind==="not_responding"?L("App not responding"):esc(c.kind))+(c.place?'<div class="muted">'+esc(c.place)+'</div>':'')+'</td><td class="r">'+bd(c.n)+'</td></tr>').join("")+'</table>':none)+'</div>';
  $("#hm").onclick=home;
}

function settings(){
  const B=[["pri","Prices and reminder message"],["sgn","Sign-up settings"],["upd","App updates (APK)"],["cfg","Values for the app"],["stf","Staff logins"],["log","Activity log"],["xs","Download shops for Excel"],["xp","Download payments for Excel"],["pwd","Change admin password"]];
  $("#app").innerHTML='<div class="actions" style="margin:0 0 10px"><button id="hm">\u2190 All shops</button></div><div class="card"><h2>Settings and tools</h2>'+B.map(b=>'<div class="shop" id="'+b[0]+'"><div class="n"><div>'+b[1]+'</div></div><span class="muted">\u203a</span></div>').join("")+'</div>';
  $("#hm").onclick=home;$("#pri").onclick=pricesCfg;$("#sgn").onclick=signupCfg;$("#upd").onclick=releases;$("#cfg").onclick=appConfig;$("#stf").onclick=staffCfg;$("#log").onclick=()=>activity();
  $("#xs").onclick=()=>download("/export/shops.csv");$("#xp").onclick=()=>download("/export/payments.csv");$("#pwd").onclick=adminPassword;
}

async function pricesCfg(){
  let c;try{c=await api("/prices")}catch(e){toast(e.message);return}
  const lab={30:"1 month",90:"3 months",180:"6 months",365:"1 year"},plans=Object.keys(c.prices);
  $("#app").innerHTML='<div class="actions" style="margin:0 0 10px"><button id="hm">\u2190 Settings</button></div><div class="card"><h2>Prices (\u09f3)</h2><p class="muted">When you renew a shop, the amount is filled in from here. Leave 0 for no fixed price.</p><form id="pf2"><table><tr><th></th>'+plans.map(p=>'<th>'+esc(p)+'</th>').join("")+'</tr>'+
   c.periods.map(d=>'<tr><td>'+lab[d]+'</td>'+plans.map(p=>'<td><input type="number" min="0" name="'+p+"_"+d+'" value="'+(c.prices[p][d]||0)+'" style="padding:8px"></td>').join("")+'</tr>').join("")+'</table>'+
   '<h3>Renewal reminder message</h3><p class="muted">Used by the Remind button. {shop} = shop name, {date} = expiry date, {days} = days left.</p><textarea name="remind" rows="4" maxlength="600">'+esc(c.remind)+'</textarea>'+
   '<div class="actions"><button class="p">Save</button></div></form></div>';
  $("#hm").onclick=settings;
  $("#pf2").onsubmit=async e=>{e.preventDefault();const f=e.target,pr={};plans.forEach(p=>{pr[p]={};c.periods.forEach(d=>pr[p][d]=+f[p+"_"+d].value||0)});
    try{await api("/prices",{prices:pr,remind:f.remind.value});PR=await api("/prices");toast("Saved");settings()}catch(x){toast(x.message)}};
}

async function staffCfg(){
  let c;try{c=await api("/staff")}catch(e){toast(e.message);return}
  $("#app").innerHTML='<div class="actions" style="margin:0 0 10px"><button id="hm">\u2190 Settings</button></div><div class="card"><h2>Staff logins</h2><p class="muted">Staff can see shops, add shops and renew them. They cannot see income, change settings, reset passwords, suspend or delete.</p>'+
   (c.staff.length?c.staff.map(t=>'<div class="shop" style="cursor:default"><div class="n"><div>'+esc(t.username)+(t.name?' \u00b7 '+esc(t.name):'')+'</div><div class="actions"><button class="s" data-st="'+esc(t.id)+'" data-a="reset">New password</button><button class="s" data-st="'+esc(t.id)+'" data-a="toggle">'+(t.active?'Switch off':'Switch on')+'</button><button class="s d" data-st="'+esc(t.id)+'" data-a="delete">Delete</button></div></div><span class="chip '+(t.active?'c-ok">On':'c-bad">Off')+'</span></div>').join(""):'<p class="muted">No staff logins yet.</p>')+'</div>'+
   '<div class="card"><h2>Add staff login</h2><form id="af"><div class="row"><label>Username<input name="username" required autocapitalize="none" placeholder="rahim"></label><label>Name<input name="name" placeholder="Rahim"></label></div><div class="err" id="ae"></div><button class="p">Add</button></form></div>';
  $("#hm").onclick=settings;
  const show=r=>showSecret("Staff login: "+r.username,"Give these to your helper. The password is shown only now.",[["Username",r.username],["Password",r.password]],"FaceLedger admin"+NL+location.origin+"/admin"+NL+"Username: "+r.username+NL+"Password: "+r.password,staffCfg);
  $("#af").onsubmit=async e=>{e.preventDefault();try{show(await api("/staff",{username:e.target.username.value,name:e.target.name.value}))}catch(x){$("#ae").textContent=x.message}};
  document.querySelectorAll("[data-st]").forEach(b=>b.onclick=async()=>{const a=b.dataset.a;if(a==="delete"&&!confirm("Delete this staff login?"))return;
    try{const r=await api("/staff/"+b.dataset.st+"/"+a,{});if(a==="reset")show(r);else staffCfg()}catch(x){toast(x.message)}});
}

async function activity(before,keep){
  let c;try{c=await api("/log"+(before?"?before="+before:""))}catch(e){toast(e.message);return}
  const rows=c.log.map(l=>'<div class="shop" style="cursor:default;align-items:flex-start"><div class="n"><div style="white-space:normal">'+esc(l.action)+(l.shop_name?' \u00b7 '+esc(l.shop_name):'')+'</div><div class="muted" style="white-space:normal">'+esc(fmtT(l.at))+' \u00b7 '+esc(l.actor)+(l.detail?' \u00b7 '+esc(l.detail):'')+'</div></div></div>').join("");
  if(!keep)$("#app").innerHTML='<div class="actions" style="margin:0 0 10px"><button id="hm">\u2190 Settings</button></div><div class="card"><h2>Activity log</h2><div id="lg"></div><div class="actions"><button id="more">Show older</button></div></div>';
  $("#lg").insertAdjacentHTML("beforeend",rows||(keep?'':'<p class="muted">Nothing yet.</p>'));
  $("#hm").onclick=settings;
  const last=c.log.length?c.log[c.log.length-1].id:0;
  if(c.log.length<100)$("#more").style.display="none";else $("#more").onclick=()=>activity(last,true);
}

function newShop(){
  $("#app").innerHTML='<div class="card"><h2>New shop</h2><form id="nf">'+
   '<label>Shop name<input name="name" required maxlength="120"></label>'+
   '<label>Mobile number (their login)<input name="phone" type="tel" inputmode="tel" required placeholder="01XXXXXXXXX" maxlength="20"></label>'+
   '<div class="row"><label>Owner name<input name="ownerName" maxlength="80"></label><label>Plan<select name="plan"><option value="basic">Basic</option><option value="standard">Standard</option><option value="pro">Pro</option></select></label></div>'+
   '<div class="row"><label>Free days to start (trial)<input name="days" type="number" value="14" min="1"></label><label>Max devices<input name="maxDevices" type="number" value="1" min="1" max="50"></label></div>'+
   '<label>Notes<textarea name="notes" rows="2"></textarea></label><div class="err" id="ne"></div>'+
   '<div class="actions"><button class="p">Create</button><button type="button" id="back">Cancel</button></div></form></div>';
  $("#back").onclick=home;
  $("#nf").onsubmit=async e=>{e.preventDefault();const f=e.target;
    try{const r=await api("/shops",{name:f.name.value,phone:f.phone.value,ownerName:f.ownerName.value,plan:f.plan.value,days:+f.days.value,maxDevices:+f.maxDevices.value,notes:f.notes.value});
      showKey(r.shop,r.password)}catch(x){$("#ne").textContent=x.message}};
}

function showKey(s,key){
  const msg=LANG==="bn"?"FaceLedger \u09b2\u0997\u0987\u09a8"+NL+"\u09ae\u09cb\u09ac\u09be\u0987\u09b2: "+ph(s.phone)+NL+"\u09aa\u09be\u09b8\u0993\u09af\u09bc\u09be\u09b0\u09cd\u09a1: "+key+NL+"FaceLedger \u0985\u09cd\u09af\u09be\u09aa \u0996\u09c1\u09b2\u09c7 \u098f\u0987 \u09a4\u09a5\u09cd\u09af \u09a6\u09bf\u09af\u09bc\u09c7 \u09b2\u0997\u0987\u09a8 \u0995\u09b0\u09c1\u09a8\u0964":"FaceLedger login"+NL+"Mobile: "+ph(s.phone)+NL+"Password: "+key+NL+"Open FaceLedger and log in with these.";
  const wn=waNumber(s.phone),wa=wn.length>=8?"https://wa.me/"+wn+"?text="+encodeURIComponent(msg):"";
  $("#app").innerHTML='<div class="card"><h2>'+esc(s.name)+'</h2><p class="muted">Send these to the shop owner. The password is shown only now \u2014 you can reset it later.</p>'+
   '<div class="muted">Mobile number</div><div class="secret">'+esc(ph(s.phone))+'</div><div class="muted">Password</div><div class="secret">'+esc(key)+'</div>'+
   '<div class="actions"><button class="p" id="cp">Copy message</button>'+(wa?'<a href="'+esc(wa)+'" target="_blank" rel="noopener"><button type="button">Send on WhatsApp</button></a>':'')+'<button id="open">Open shop</button><button id="hm">All shops</button></div></div>';
  $("#cp").onclick=()=>copy(msg);$("#hm").onclick=home;$("#open").onclick=()=>shop(s.id);
}

function payHistory(s,payments,own){
  const rows=payments.map(p=>'<tr><td>'+L(p.method||"")+'<div class="muted">'+esc(p.ref||"")+(p.actor?" \u00b7 "+esc(p.actor):"")+'</div></td><td>'+fmtD(p.at)+'</td><td style="text-align:right"><b>'+money(p.amount)+'</b><div class="muted">+'+bd(p.days)+(own?' <button class="s d" data-pay="'+esc(p.id)+'" data-amt="'+p.amount+'" data-days="'+p.days+'">'+L("Remove")+'</button>':'')+'</div></td></tr>');
  rows.push('<tr><td>'+L("Free trial")+'<div class="muted">'+L(s.source==="signup"?"in app":"by admin")+'</div></td><td>'+fmtD(s.created_at)+'</td><td style="text-align:right">'+money(0)+'</td></tr>');
  return '<table><tr><th>'+L("Method")+'</th><th>'+L("Date")+'</th><th style="text-align:right">\u09f3</th></tr>'+rows.join("")+'</table>';
}
function advancedHTML(s,d){
  return '<form id="ef" style="margin-top:10px"><label>'+L("Shop name")+'<input name="name" value="'+esc(s.name)+'"></label>'+
    '<label>'+L("Mobile number (their login)")+'<input name="phone" type="tel" inputmode="tel" value="'+esc(ph(s.phone))+'" placeholder="01XXXXXXXXX" maxlength="20"></label>'+
    '<div class="row"><label>'+L("Owner name")+'<input name="ownerName" value="'+esc(s.owner_name||"")+'" maxlength="80"></label><label>'+L("Max devices")+'<input name="maxDevices" type="number" min="1" max="50" value="'+s.max_devices+'"></label></div>'+
    '<label>'+L("Valid until (fix date)")+'<input name="vu" type="date" value="'+new Date(s.valid_until+6*3600000).toISOString().slice(0,10)+'"></label>'+
    '<div class="actions"><button class="p">'+L("Save")+'</button></div></form>'+
    '<h3>'+L("Devices")+'</h3>'+(d.devices.length?'<table><tr><th>'+L("Name")+'</th><th>'+L("Last seen")+'</th><th></th></tr>'+d.devices.map(v=>'<tr><td>'+esc(v.name)+'<div class="muted">'+esc(v.app_version)+(v.revoked?" \u00b7 "+L("removed"):"")+'</div></td><td>'+esc(fmtTD(v.last_seen))+'</td><td><button class="s '+(v.revoked?"":"d")+'" data-dev="'+esc(v.id)+'" data-a="'+(v.revoked?"restore":"revoke")+'">'+(v.revoked?L("Restore"):L("Remove"))+'</button></td></tr>').join("")+'</table>':'<p class="muted">'+L("Not activated on any device yet.")+'</p>')+
    '<h3>'+L("Delete this shop")+'</h3><p class="muted">'+L("For test or junk accounts. Removes the shop, its devices and its payment history for good. To stop a real customer, use Suspend instead.")+'</p><form id="df"><label>'+L("Type the shop name to confirm")+'<input name="c" autocomplete="off"></label><div class="err" id="de"></div><button class="d">'+L("Delete shop")+'</button></form>';
}
function wireAdvanced(s,d,id){
  const ef=$("#ef");
  if(ef)ef.onsubmit=async e=>{e.preventDefault();const f=e.target;const vu=f.vu.value&&f.vu.value!==f.vu.defaultValue?Date.parse(f.vu.value+"T23:59:59+06:00"):0;
    try{await api("/shops/"+id+"/update",{name:f.name.value,phone:f.phone.value,ownerName:f.ownerName.value,maxDevices:+f.maxDevices.value,validUntil:vu||undefined});toast(L("Saved"));shop(id)}catch(x){toast(x.message)}};
  const df=$("#df");
  if(df)df.onsubmit=async e=>{e.preventDefault();try{await api("/shops/"+id+"/delete",{confirm:e.target.c.value});toast(L("Shop deleted"));home()}catch(x){$("#de").textContent=x.message}};
  document.querySelectorAll("[data-dev]").forEach(b=>b.onclick=async()=>{if(b.dataset.a==="revoke"&&!confirm("Remove this device? It will stop working at its next sync."))return;await api("/devices/"+b.dataset.dev+"/"+b.dataset.a,{});shop(id)});
}
async function shop(id){
  $("#app").innerHTML='<p class="muted">'+L("Loading\u2026")+'</p>';closeSheet();
  let d;try{d=await api("/shops/"+id)}catch(e){toast(e.message);return home()}
  const s=d.shop,now=Date.now(),pr=pill(s,now),own=ME.role==="owner";
  const lastSeen=d.devices.reduce((a,v)=>Math.max(a,v.last_seen||0),0),activeDev=d.devices.filter(x=>!x.revoked).length,mprice=planPrice(s.plan,30),after=()=>shop(id);
  $("#app").innerHTML=
   '<div class="actions" style="margin:0 0 10px"><button id="hm">\u2190 '+L("All shops")+'</button></div>'+
   '<div class="card"><h2>'+esc(s.name)+' <span class="chip '+pr[0]+'">'+esc(pr[1])+'</span></h2><div class="info">'+
     '<div class="k">'+L("Owner")+'</div><div>'+esc(s.owner_name||"\u2014")+'</div>'+
     '<div class="k">'+L("Mobile")+'</div><div><b>'+esc(ph(s.phone)||"\u2014")+'</b>'+(s.phone?'<a class="callw" href="'+esc(telHref(s.phone))+'"><button type="button" class="s callmini">'+L("Call")+'</button></a>':'')+'</div>'+
     '<div class="k">'+L("Plan")+'</div><div>'+L(cap(s.plan))+(mprice?' \u00b7 '+money(mprice)+' / '+L("month"):'')+'</div>'+
     '<div class="k">'+L("Expiry")+'</div><div>'+fmtD(s.valid_until)+' \u00b7 '+esc(pr[1])+'</div>'+
     '<div class="k">'+L("Devices")+'</div><div>'+bd(activeDev)+' / '+bd(s.max_devices)+'</div>'+
     '<div class="k">'+L("Signed up")+'</div><div>'+L(s.source==="signup"?"in app":"by admin")+' \u00b7 '+fmtD(s.created_at)+'</div>'+
     '<div class="k">'+L("Last seen")+'</div><div>'+esc(fmtTD(lastSeen))+'</div></div>'+
     '<div class="actions" style="margin-top:12px"><button class="p" id="ren" style="flex:1">'+L("Renew")+'</button></div>'+
     (own?'<div class="grid4"><button id="g_pw">'+L("Reset password")+'</button><button id="g_sus">'+(s.suspended?L("Reactivate"):L("Suspend"))+'</button><button id="g_dev">'+L("Reset device")+'</button><button id="g_plan">'+L("Change plan")+'</button></div>':'')+'</div>'+
   '<div class="card"><h2>'+L("Payment history")+'</h2>'+payHistory(s,d.payments,own)+'</div>'+
   (own?'<div class="card"><h2>'+L("Notes")+'</h2><textarea id="nt" rows="3">'+esc(s.notes||"")+'</textarea><div class="actions"><button class="p" id="nts">'+L("Save notes")+'</button></div></div>':'')+
   (own?'<details class="card"><summary>'+L("Advanced")+'</summary>'+advancedHTML(s,d)+'</details>':'');
  $("#hm").onclick=home;$("#ren").onclick=()=>openRenew(s,after);
  if(own){
    $("#g_pw").onclick=()=>resetPwFlow(s,after);$("#g_sus").onclick=()=>suspendFlow(s,after);$("#g_dev").onclick=()=>resetDeviceFlow(s,after);$("#g_plan").onclick=()=>changePlanFlow(s,after);
    $("#nts").onclick=async()=>{try{await api("/shops/"+id+"/update",{notes:$("#nt").value});toast(L("Saved"))}catch(x){toast(x.message)}};
    document.querySelectorAll("[data-pay]").forEach(b=>b.onclick=async()=>{if(!confirm("Remove this payment of "+tk(b.dataset.amt)+" and take back its "+b.dataset.days+" days?"))return;try{await api("/payments/"+b.dataset.pay+"/delete",{rollback:true});toast("Payment removed");shop(id)}catch(x){toast(x.message)}});
    wireAdvanced(s,d,id);
  }
}
const mb=n=>(n/1048576).toFixed(1)+" MB";
async function releases(refresh){
  $("#app").innerHTML='<p class="muted">Loading\u2026</p>';
  let g;try{g=await api("/github"+(refresh===true?"?refresh=1":""))}catch(e){toast(e.message);return home()}
  if(g.storage&&!g.repo)return releasesR2();
  const R=g.releases;
  $("#app").innerHTML=
   '<div class="actions" style="margin:0 0 10px"><button id="hm">\u2190 All shops</button></div>'+
   '<div class="card"><h2>App updates from GitHub</h2><p class="muted">Publish a release on GitHub as you do now (tag <b>build-123</b>, file <b>FaceLedger-b123\u2026.apk</b>). Shops get it from this server; only logged-in devices can download. Mark a release as "pre-release" on GitHub to hide it from shops.</p>'+
     '<form id="gf"><label>GitHub repository (owner/name)<input name="repo" value="'+esc(g.repo)+'" placeholder="IRSUP1/faceledger" autocapitalize="none"></label>'+
     '<div class="err" id="ge">'+esc(g.error||"")+'</div><div class="actions"><button class="p">Save</button><button type="button" id="rf">Check GitHub now</button>'+(g.storage?'<button type="button" id="r2">Uploaded files</button>':'')+'</div></form>'+
     '<p class="muted">'+(g.hasToken?'Access token: set (private repositories work).':'Access token: not set. Fine for a public repository. For a private one, add a secret named GITHUB_TOKEN to this Worker in Cloudflare.')+(g.checkedAt?' Last checked '+fmtT(g.checkedAt)+'.':'')+'</p></div>'+
   '<div class="card"><h2>Versions</h2>'+(R.length?R.map((r,i)=>'<div class="shop" style="cursor:default;align-items:flex-start"><div class="n"><div>b'+r.build+' \u00b7 '+esc(r.name)+'</div><div class="muted">'+mb(r.size)+' \u00b7 '+fmt(r.at)+'</div>'+(r.notes?'<div class="muted" style="white-space:pre-wrap">'+esc(r.notes)+'</div>':'')+
      '<div class="actions"><a href="'+esc(r.url)+'"><button type="button" class="s">Download through server</button></a></div></div><span class="chip '+(i===0?'c-ok">Live':'c-warn">Old')+'</span></div>').join(""):'<p class="muted">'+(g.repo?'No usable releases found yet.':'Enter your repository above to start.')+' Shops see no update.</p>')+'</div>';
  $("#hm").onclick=home;$("#rf").onclick=()=>releases(true);if($("#r2"))$("#r2").onclick=releasesR2;
  $("#gf").onsubmit=async e=>{e.preventDefault();try{const r=await api("/github",{repo:e.target.repo.value});toast(r.error?r.error:(r.repo?"Saved: "+r.count+" release(s) found":"Cleared"));releases()}catch(x){$("#ge").textContent=x.message}};
}
async function releasesR2(){
  $("#app").innerHTML='<p class="muted">Loading\u2026</p>';
  let d;try{d=await api("/releases")}catch(e){toast(e.message);return home()}
  const R=d.releases,latest=(R.find(r=>r.published)||{}).build;
  $("#app").innerHTML=
   '<div class="actions" style="margin:0 0 10px"><button id="hm">\u2190 All shops</button></div>'+
   '<div class="card"><h2>Upload new version</h2><form id="uf">'+
     '<label>APK file<input type="file" name="file" accept=".apk,application/vnd.android.package-archive" required></label>'+
     '<div class="row"><label>Build number<input name="build" type="number" min="1" required placeholder="99"></label><label>Version name<input name="name" placeholder="1.2.3" maxlength="60"></label></div>'+
     '<label>What\u2019s new (shown in the app)<textarea name="notes" rows="3" maxlength="3000"></textarea></label>'+
     '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="draft" style="width:auto"> Upload as draft (shops don\u2019t see it until you publish)</label>'+
     '<div class="muted" id="up"></div><div class="err" id="ue"></div><div class="actions"><button class="p" id="ub">Upload</button></div></form></div>'+
   '<div class="card"><h2>Versions</h2>'+(R.length?R.map(r=>'<div class="shop" style="cursor:default;align-items:flex-start"><div class="n"><div>b'+r.build+' \u00b7 '+esc(r.name)+'</div><div class="muted">'+mb(r.size)+' \u00b7 '+fmt(r.uploaded_at)+'</div>'+(r.notes?'<div class="muted" style="white-space:pre-wrap">'+esc(r.notes)+'</div>':'')+
      '<div class="actions"><a href="'+esc(r.url)+'"><button type="button" class="s">Download</button></a><button class="s" data-pub="'+r.build+'" data-v="'+(r.published?0:1)+'">'+(r.published?'Unpublish':'Publish')+'</button><button class="s d" data-del="'+r.build+'">Delete</button></div></div>'+
      '<span class="chip '+(r.build===latest?'c-ok">Live':r.published?'c-warn">Old':'c-bad">Draft')+'</span></div>').join(""):'<p class="muted">No versions uploaded yet. Shops see no update.</p>')+'</div>';
  $("#hm").onclick=home;
  const f=$("#uf");
  f.file.onchange=()=>{const n=f.file.files[0]&&f.file.files[0].name||"",m=/b0*(\\d+)/i.exec(n),v=/v(\\d+)[_.](\\d+)[_.](\\d+)/i.exec(n);if(m&&!f.build.value)f.build.value=m[1];if(v&&!f.name.value)f.name.value=v[1]+"."+v[2]+"."+v[3]};
  f.onsubmit=e=>{e.preventDefault();const file=f.file.files[0];if(!file)return;$("#ue").textContent="";
    const b=+f.build.value;
    if(R.some(r=>r.build===b)&&!confirm("Build "+b+" already exists. Replace it?"))return;
    if(latest&&b<latest&&!f.draft.checked&&!confirm("Build "+b+" is lower than the live build "+latest+". Phones only update to a higher build. Upload anyway?"))return;
    const q="?build="+b+"&name="+encodeURIComponent(f.name.value)+"&notes="+encodeURIComponent(f.notes.value)+"&draft="+(f.draft.checked?1:0);
    const x=new XMLHttpRequest();x.open("PUT","/admin/api/releases"+q);x.setRequestHeader("authorization","Bearer "+TOKEN);x.setRequestHeader("content-type","application/octet-stream");
    $("#ub").disabled=true;
    x.upload.onprogress=ev=>{if(ev.lengthComputable)$("#up").textContent="Uploading\u2026 "+Math.round(ev.loaded/ev.total*100)+"% of "+mb(ev.total)};
    x.onerror=()=>{$("#ub").disabled=false;$("#up").textContent="";$("#ue").textContent="Upload failed. Check the internet and try again."};
    x.onload=()=>{let j={};try{j=JSON.parse(x.responseText)}catch{}
      if(x.status===200){toast("Uploaded b"+b);releasesR2()}else{$("#ub").disabled=false;$("#up").textContent="";$("#ue").textContent=j.error||("Error "+x.status)}};
    x.send(file)};
  document.querySelectorAll("[data-pub]").forEach(el=>el.onclick=async()=>{await api("/releases/"+el.dataset.pub+"/update",{published:el.dataset.v==="1"});releasesR2()});
  document.querySelectorAll("[data-del]").forEach(el=>el.onclick=async()=>{if(!confirm("Delete build "+el.dataset.del+" from the server?"))return;await api("/releases/"+el.dataset.del+"/delete",{});releasesR2()});
}
topBar();if(LANG==="bn"){document.documentElement.lang="bn";tr(document.body);OBS.observe(document.body,{childList:true,subtree:true,characterData:true})}
TOKEN?start():login();
</script></body></html>`;

const DAY = 86400000;
const PLANS = {
  basic:    { billing: true, customers: true, faces: true },
  standard: { billing: true, customers: true, faces: true, inventory: true, profit: true },
  pro:      { billing: true, customers: true, faces: true, inventory: true, profit: true, analytics: true, multiCam: true },
};
const LAST_SEEN_EVERY = 10 * 60000; // write last_seen at most every 10 min (saves D1 writes)

// ---------- helpers ----------
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, x-app-version, x-fl-backup",
  "access-control-expose-headers": "x-fl-backup",
  "access-control-max-age": "86400",
};
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...CORS } });
const fail = (status, code, error, extra) => json({ code, error, ...(extra || {}) }, status);

const enc = new TextEncoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (u8) => b64(u8).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const uuid = () => crypto.randomUUID();

async function sha256(s) {
  const h = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  const x = enc.encode(String(a)), y = enc.encode(String(b));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}

// Same canonical JSON the app uses before verifying (keys sorted, recursive).
function canonical(v) {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (v && typeof v === "object")
    return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
  return JSON.stringify(v);
}

// Readable codes, no 0/O/1/I to avoid typing mistakes.
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = (n) => [...rand(n)].map((b) => ALPHA[b % ALPHA.length]).join("");
const newShopCode = () => "FL-" + code(6);
const newActivationKey = () => [code(4), code(4), code(4), code(4)].join("-");
const normKey = (k) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
// Passwords: you give each shop a starting password; they can change it in the app.
const PW_ALPHA = "abcdefghjkmnpqrstuvwxyz23456789";
const newPassword = () => { const c = [...rand(8)].map((b) => PW_ALPHA[b % PW_ALPHA.length]).join(""); return c.slice(0, 4) + "-" + c.slice(4); };
const hashPassword = async (pw) => { const salt = b64url(rand(16)); return salt + ":" + (await sha256(salt + pw)); };
async function checkPassword(pw, stored) {
  const [salt, hash] = String(stored || "").split(":");
  return !!hash && safeEqual(await sha256(salt + pw), hash);
}
// Bangladesh mobile numbers. Accepts 01XXXXXXXXX, 8801XXXXXXXXX, +8801XXXXXXXXX, Bangla digits,
// spaces and dashes. Returns "+8801XXXXXXXXX", or "" when it is not a valid number.
function normPhone(v) {
  let d = "";
  for (const ch of String(v == null ? "" : v)) {
    const c = ch.codePointAt(0);
    if (c >= 48 && c <= 57) d += ch;
    else if (c >= 0x09e6 && c <= 0x09ef) d += String(c - 0x09e6);
  }
  if (d.startsWith("880")) d = d.slice(2);
  return /^01[3-9][0-9]{8}$/.test(d) ? "+88" + d : "";
}
const MAX_FAILS = 10, LOCK_MS = 15 * 60000; // staff logins: 10 wrong passwords -> locked for 15 minutes
const SHOP_FAILS = 5, SHOP_LOCK = 5 * 60000; // shop logins: 5 wrong passwords -> locked for 5 minutes
const MIN_PW = 6;

// ---------- signing ----------
// Keys come from the LICENCE_PRIVATE_KEY secret if you set one. Otherwise the server makes
// its own key the first time it runs and keeps it in the database (settings table).
let keysPromise;
function getKeys(env) {
  if (!keysPromise) keysPromise = loadKeys(env).catch((e) => { keysPromise = null; throw e; });
  return keysPromise;
}
async function loadKeys(env) {
  let seedB64 = (env.LICENCE_PRIVATE_KEY || "").trim();
  if (!seedB64) {
    await env.DB.prepare("INSERT OR IGNORE INTO settings (k, v) VALUES ('licence_seed', ?)").bind(b64(rand(32))).run();
    seedB64 = (await env.DB.prepare("SELECT v FROM settings WHERE k = 'licence_seed'").first()).v;
  }
  const seed = unb64(seedB64);
  if (seed.length !== 32) throw new Error("LICENCE_PRIVATE_KEY must be a base64 32-byte Ed25519 seed");
  // PKCS#8 wrapper for a raw Ed25519 seed
  const der = new Uint8Array([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20, ...seed]);
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "Ed25519" }, true, ["sign"]);
  const jwk = await crypto.subtle.exportKey("jwk", key);
  const pub = jwk.x ? b64(unb64(jwk.x.replace(/-/g, "+").replace(/_/g, "/"))) : env.LICENCE_PUBLIC_KEY;
  return { key, pub, seedB64 };
}

// Tables are created automatically the first time the server runs.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS shops (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, owner_phone TEXT NOT NULL DEFAULT '', plan TEXT NOT NULL DEFAULT 'basic', valid_until INTEGER NOT NULL, max_devices INTEGER NOT NULL DEFAULT 1, suspended INTEGER NOT NULL DEFAULT 0, key_hash TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, shop_id TEXT NOT NULL REFERENCES shops(id), name TEXT NOT NULL DEFAULT '', token_hash TEXT NOT NULL UNIQUE, app_version TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL DEFAULT 0, revoked INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS devices_shop ON devices(shop_id)`,
  `CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, shop_id TEXT NOT NULL REFERENCES shops(id), amount INTEGER NOT NULL DEFAULT 0, method TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL DEFAULT '', days INTEGER NOT NULL DEFAULT 0, new_until INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS payments_shop ON payments(shop_id)`,
  `CREATE TABLE IF NOT EXISTS releases (build INTEGER PRIMARY KEY, name TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', r2_key TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 1, uploaded_at INTEGER NOT NULL)`,
];
// Later changes to existing tables. Each runs once; the version is kept in settings.
const MIGRATIONS = {
  2: [ // email + password login
    `ALTER TABLE shops ADD COLUMN email TEXT`,
    `ALTER TABLE shops ADD COLUMN pw_hash TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE shops ADD COLUMN fail_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE shops ADD COLUMN fail_until INTEGER NOT NULL DEFAULT 0`,
    `CREATE UNIQUE INDEX IF NOT EXISTS shops_email ON shops(email)`,
  ],
  3: [ // shops can sign up by themselves in the app
    `ALTER TABLE shops ADD COLUMN source TEXT NOT NULL DEFAULT 'admin'`,
    `ALTER TABLE shops ADD COLUMN signup_install TEXT`,
    `CREATE TABLE IF NOT EXISTS signups (at INTEGER NOT NULL, ip TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS signups_at ON signups(at)`,
  ],
  4: [ // staff logins, activity log, who took each payment
    `CREATE TABLE IF NOT EXISTS staff (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '', pw_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, fail_count INTEGER NOT NULL DEFAULT 0, fail_until INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, shop_id TEXT NOT NULL DEFAULT '', shop_name TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '')`,
    `CREATE INDEX IF NOT EXISTS log_at ON log(at)`,
    `ALTER TABLE payments ADD COLUMN actor TEXT NOT NULL DEFAULT ''`,
  ],
  5: [ // accounts are Bangladesh mobile numbers, not emails
    `ALTER TABLE shops ADD COLUMN phone TEXT`,
    `ALTER TABLE shops ADD COLUMN owner_name TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE shops ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0`,
    `CREATE UNIQUE INDEX IF NOT EXISTS shops_phone ON shops(phone)`,
    `CREATE TABLE IF NOT EXISTS phone_checks (at INTEGER NOT NULL, ip TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS phone_checks_at ON phone_checks(at)`,
    // carry over any usable number typed into the old "owner phone" box
    async (env) => {
      const { results } = await env.DB.prepare("SELECT id, owner_phone FROM shops WHERE phone IS NULL").all();
      for (const r of results) {
        const ph = normPhone(r.owner_phone);
        if (ph) try { await env.DB.prepare("UPDATE shops SET phone = ? WHERE id = ?").bind(ph, r.id).run(); } catch {}
      }
    },
    // email is no longer used; drop it where the database allows
    { optional: `DROP INDEX IF EXISTS shops_email` },
    { optional: `ALTER TABLE shops DROP COLUMN email` },
  ],
  6: [ // shop profile: a postal address and a second, free-text phone (may be a landline)
    `ALTER TABLE shops ADD COLUMN address TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE shops ADD COLUMN extra_phone TEXT NOT NULL DEFAULT ''`,
  ],
  7: [ // the shared product catalog (barcode -> names, size, MRP, category); one vote per shop per barcode
    `CREATE TABLE IF NOT EXISTS catalog_votes (barcode TEXT NOT NULL, voter TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '', name_bn TEXT NOT NULL DEFAULT '', size TEXT NOT NULL DEFAULT '', mrp INTEGER NOT NULL DEFAULT 0, category TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, PRIMARY KEY (barcode, voter))`,
    `CREATE INDEX IF NOT EXISTS catalog_votes_voter_at ON catalog_votes(voter, at)`,
  ],
  8: [ // online backup: the list (bytes are in KV, binding BACKUPS) + uploads per shop per day
    `CREATE TABLE IF NOT EXISTS backups (shop_id TEXT NOT NULL, id TEXT NOT NULL, slot INTEGER NOT NULL, created_at INTEGER NOT NULL, app_version TEXT NOT NULL DEFAULT '', bytes INTEGER NOT NULL, meta TEXT NOT NULL, PRIMARY KEY (shop_id, id))`,
    `CREATE INDEX IF NOT EXISTS backups_shop ON backups(shop_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS backup_uploads (shop_id TEXT NOT NULL, at INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS backup_uploads_shop ON backup_uploads(shop_id, at)`,
  ],
};
async function setupDb(env) {
  await env.DB.batch(SCHEMA.map((q) => env.DB.prepare(q)));
  const row = await env.DB.prepare("SELECT v FROM settings WHERE k = 'schema_v'").first();
  let v = row ? +row.v : 1;
  for (const n of Object.keys(MIGRATIONS).map(Number).sort((a, b) => a - b)) {
    if (n <= v) continue;
    for (const q of MIGRATIONS[n]) {
      if (typeof q === "function") { await q(env); continue; }
      try { await env.DB.prepare(q.optional || q).run(); }
      catch (e) { if (!q.optional && !/duplicate column|already exists/i.test(String(e && e.message))) throw e; }
    }
    await env.DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('schema_v', ?)").bind(String(n)).run();
    v = n;
  }
}
let schemaPromise;
function ensureSchema(env) {
  if (!schemaPromise) schemaPromise = setupDb(env).catch((e) => { schemaPromise = null; throw e; });
  return schemaPromise;
}

async function makeLicence(env, shop, deviceId) {
  const plan = PLANS[shop.plan] ? shop.plan : "basic";
  const payload = {
    shopId: shop.id,
    shopCode: shop.code,
    shopName: shop.name,
    deviceId,
    plan,
    features: PLANS[plan],
    validUntil: shop.valid_until,
    issuedAt: Date.now(),
    suspended: !!shop.suspended,
  };
  const sig = await crypto.subtle.sign({ name: "Ed25519" }, (await getKeys(env)).key, enc.encode(canonical(payload)));
  return { payload, sig: b64(new Uint8Array(sig)) };
}

const shopInfo = (s) => ({ id: s.id, code: s.code, name: s.name, ownerName: s.owner_name || "", phone: s.phone || "", address: s.address || "", extraPhone: s.extra_phone || "" });

// The account profile the app shows and edits. phone/plan/validUntil/suspended are read-only here.
const profileInfo = (s) => ({
  shopName: s.name,
  ownerName: s.owner_name || "",
  phone: s.phone || "",
  extraPhone: s.extra_phone || "",
  address: s.address || "",
  plan: PLANS[s.plan] ? s.plan : "basic",
  validUntil: s.valid_until,
  suspended: !!s.suspended,
});

// ---------- app API ----------
// Login from the app: { phone, password }.
async function findLogin(env, body) {
  const phone = normPhone(body.phone);
  const pw = String(body.password || "").trim();
  if (!phone || !pw) return { err: fail(400, "invalid", "Enter your mobile number and password.") };
  const shop = await env.DB.prepare("SELECT * FROM shops WHERE phone = ?").bind(phone).first();
  const now = Date.now();
  if (shop && shop.fail_until > now)
    return { err: fail(429, "locked", "Too many wrong passwords. Try again in a few minutes.", { retryAfter: Math.ceil((shop.fail_until - now) / 1000) }) };
  if (!shop || !(await checkPassword(pw, shop.pw_hash))) {
    if (shop) {
      const fails = shop.fail_count + 1;
      await env.DB.prepare("UPDATE shops SET fail_count = ?, fail_until = ? WHERE id = ?")
        .bind(fails >= SHOP_FAILS ? 0 : fails, fails >= SHOP_FAILS ? now + SHOP_LOCK : 0, shop.id).run();
    }
    return { err: fail(403, "bad_credentials", "Mobile number or password is wrong.") };
  }
  if (shop.fail_count) await env.DB.prepare("UPDATE shops SET fail_count = 0, fail_until = 0 WHERE id = ?").bind(shop.id).run();
  return { shop };
}

async function activate(req, env) {
  let body;
  try { body = await req.json(); } catch { return fail(400, "bad_request", "Invalid request"); }
  const deviceName = String(body.deviceName || "Device").slice(0, 80);
  const { shop, err } = await findLogin(env, body);
  if (err) return err;
  if (shop.suspended) return fail(403, "suspended", "This account is suspended. Contact your FaceLedger provider.");

  const { n } = await env.DB.prepare("SELECT COUNT(*) n FROM devices WHERE shop_id = ? AND revoked = 0").bind(shop.id).first();
  if (n >= shop.max_devices)
    return fail(403, "device_limit", `Device limit reached (${shop.max_devices}). Ask your provider to remove an old device or raise the limit.`, { limit: shop.max_devices });

  const deviceId = uuid();
  const token = b64url(rand(32));
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO devices (id, shop_id, name, token_hash, app_version, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(deviceId, shop.id, deviceName, await sha256(token), String(body.appVersion || "").slice(0, 40), now, now).run();

  return json({
    deviceId,
    token,
    shop: shopInfo(shop),
    licence: await makeLicence(env, shop, deviceId),
    publicKey: (await getKeys(env)).pub,
  });
}

// ---------- self signup (no email service: the address is not verified) ----------
const SIGNUP_PER_IP = 3;     // new accounts per internet address per 24 hours
const SIGNUP_PER_DAY = 100;  // new accounts in total per 24 hours
async function signupSettings(env) {
  const { results } = await env.DB.prepare("SELECT k, v FROM settings WHERE k IN ('signup_on','signup_days','signup_plan')").all();
  const m = Object.fromEntries(results.map((r) => [r.k, r.v]));
  return { on: m.signup_on !== "0", days: Math.max(1, Math.min(365, +m.signup_days || 14)), plan: PLANS[m.signup_plan] ? m.signup_plan : "basic" };
}
const CHECKS_PER_IP = 30;    // phone-check calls per internet address per hour
const ipKey = async (req) => sha256("ip|" + (req.headers.get("cf-connecting-ip") || "unknown"));
async function signupQuota(env, ip, now) {
  const c = await env.DB.prepare("SELECT COUNT(*) total, SUM(CASE WHEN ip = ? THEN 1 ELSE 0 END) mine FROM signups WHERE at > ?").bind(ip, now - DAY).first();
  return (c.mine || 0) < SIGNUP_PER_IP && (c.total || 0) < SIGNUP_PER_DAY;
}
const LIMIT_MSG = "Too many new accounts right now. Try again tomorrow, or contact your FaceLedger provider.";
const CLOSED_MSG = "Sign up is closed. Contact your FaceLedger provider for an account.";

// POST /api/v1/phone-check { phone } -> { available }
async function phoneCheck(req, env) {
  let body;
  try { body = await req.json(); } catch { return fail(400, "bad_request", "Invalid request"); }
  if (!(await signupSettings(env)).on) return fail(403, "signup_closed", CLOSED_MSG);
  const phone = normPhone(body.phone);
  if (!phone) return fail(400, "invalid", "Enter a valid Bangladesh mobile number.");
  const now = Date.now(), ip = await ipKey(req);
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM phone_checks WHERE ip = ? AND at > ?").bind(ip, now - 3600000).first();
  if (n.n >= CHECKS_PER_IP || !(await signupQuota(env, ip, now))) return fail(429, "signup_limit", LIMIT_MSG);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO phone_checks (at, ip) VALUES (?, ?)").bind(now, ip),
    env.DB.prepare("DELETE FROM phone_checks WHERE at < ?").bind(now - DAY),
  ]);
  const taken = await env.DB.prepare("SELECT 1 FROM shops WHERE phone = ?").bind(phone).first();
  return json({ available: !taken });
}

// POST /api/v1/signup { shopName, ownerName, phone, password, deviceName, appVersion, installId }
// Creates the account with a free trial and logs this device in (same answer as /activate).
async function signup(req, env) {
  let body;
  try { body = await req.json(); } catch { return fail(400, "bad_request", "Invalid request"); }
  const cfg = await signupSettings(env);
  if (!cfg.on) return fail(403, "signup_closed", CLOSED_MSG);
  const name = String(body.shopName || "").trim().slice(0, 120);
  const ownerName = String(body.ownerName || "").trim().slice(0, 80);
  const phone = normPhone(body.phone);
  const pw = String(body.password || "").trim();
  const install = String(body.installId || "").trim().slice(0, 100);
  if (!name) return fail(400, "invalid", "Enter your shop name.");
  if (!phone) return fail(400, "invalid", "Enter a valid Bangladesh mobile number.");
  if (pw.length < MIN_PW) return fail(400, "invalid", `The password needs at least ${MIN_PW} characters.`);
  if (await env.DB.prepare("SELECT 1 FROM shops WHERE phone = ?").bind(phone).first())
    return fail(409, "phone_taken", "This mobile number already has an account. Log in instead.");
  if (install && (await env.DB.prepare("SELECT 1 FROM shops WHERE signup_install = ?").bind(install).first()))
    return fail(403, "trial_used", "This phone has already used its free trial. Log in, or contact your FaceLedger provider.");
  const now = Date.now(), ip = await ipKey(req);
  if (!(await signupQuota(env, ip, now))) return fail(429, "signup_limit", LIMIT_MSG);

  const shop = { id: uuid(), code: newShopCode(), phone, owner_name: ownerName, name, plan: cfg.plan, valid_until: now + cfg.days * DAY, suspended: 0 };
  const deviceId = uuid(), token = b64url(rand(32));
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO shops (id, code, phone, owner_name, name, plan, valid_until, max_devices, key_hash, pw_hash, notes, created_at, source, signup_install) VALUES (?,?,?,?,?,?,?,1,'',?,'',?,'signup',?)"
    ).bind(shop.id, shop.code, phone, ownerName, name, shop.plan, shop.valid_until, await hashPassword(pw), now, install || null),
    env.DB.prepare("INSERT INTO devices (id, shop_id, name, token_hash, app_version, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(deviceId, shop.id, String(body.deviceName || "Device").slice(0, 80), await sha256(token), String(body.appVersion || "").slice(0, 40), now, now),
    env.DB.prepare("INSERT INTO signups (at, ip) VALUES (?, ?)").bind(now, ip),
    env.DB.prepare("DELETE FROM signups WHERE at < ?").bind(now - 7 * DAY),
    env.DB.prepare("INSERT INTO log (at, actor, action, shop_id, shop_name, detail) VALUES (?,?,?,?,?,?)").bind(now, "App sign-up", "Signed up", shop.id, name, `${phone}, ${cfg.plan}, ${cfg.days} days trial`),
  ]);
  return json({ deviceId, token, shop: shopInfo(shop), licence: await makeLicence(env, shop, deviceId), publicKey: (await getKeys(env)).pub, trialDays: cfg.days });
}

// POST /api/v1/password { phone, password, newPassword } - lets a shop choose its own password.
async function changePassword(req, env) {
  let body;
  try { body = await req.json(); } catch { return fail(400, "bad_request", "Invalid request"); }
  const { shop, err } = await findLogin(env, body);
  if (err) return err;
  const np = String(body.newPassword || "").trim();
  if (np.length < MIN_PW) return fail(400, "invalid", `The new password needs at least ${MIN_PW} characters.`);
  await env.DB.prepare("UPDATE shops SET pw_hash = ? WHERE id = ?").bind(await hashPassword(np), shop.id).run();
  return json({ ok: true });
}

async function deviceFromToken(req, env) {
  const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") || "");
  if (!m) return null;
  return env.DB.prepare(
    "SELECT d.id did, d.revoked, d.last_seen, s.* FROM devices d JOIN shops s ON s.id = d.shop_id WHERE d.token_hash = ?"
  ).bind(await sha256(m[1])).first();
}

async function sync(req, env) {
  // The request body (the shop's data) is deliberately never read or stored.
  const row = await deviceFromToken(req, env);
  if (!row || row.revoked) return fail(401, "device_revoked", "This device was removed from the shop account.");

  const now = Date.now();
  if (now - row.last_seen > LAST_SEEN_EVERY) {
    await env.DB.prepare("UPDATE devices SET last_seen = ?, app_version = ? WHERE id = ?")
      .bind(now, String(req.headers.get("x-app-version") || "").slice(0, 40), row.did).run();
  }
  return json({
    pushed: { rejected: [] }, // app marks its uploaded rows as done
    changes: [],
    cursor: 0,
    hasMore: false,
    licence: await makeLicence(env, row, row.did),
    serverTime: now,
  });
}

// POST /api/v1/logout  Authorization: Bearer <device token>  -> { ok:true }
// Signs this one device out: removes it from the shop (same as an admin revoke),
// so it stops counting toward the device limit and a one-device shop can log in
// again elsewhere. Idempotent and side-effect-free: unknown/already-removed token
// still returns 200 {ok:true}; never touches shop data, the licence or the account.
async function logout(req, env) {
  const row = await deviceFromToken(req, env);
  if (row && !row.revoked)
    await env.DB.prepare("UPDATE devices SET revoked = 1 WHERE id = ?").bind(row.did).run();
  return json({ ok: true });
}

// POST /api/v1/profile  Authorization: Bearer <device token>
// Body = any subset of { shopName, ownerName, address, extraPhone }; an empty body reads only.
// phone, plan, validUntil and suspended are read-only (ignored if sent). Returns the full profile.
// Updating the shop name or owner name here is what future licences and the admin panel show.
// ---- the shared product catalog ----
const CATALOG_CODE = /^[0-9A-Za-z-]{4,40}$/;
const catText = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
async function catalogDevice(req, env) {
  const row = await deviceFromToken(req, env);
  if (!row || row.revoked) return { error: fail(401, "device_revoked", "This device was removed from the shop account.") };
  if (row.suspended) return { error: fail(403, "suspended", "This shop is suspended.") };
  return { voter: await sha256("catalog-voter:" + row.id) }; // one vote per shop, without keeping the shop's id
}
async function catalogLookup(req, env) {
  const d = await catalogDevice(req, env); if (d.error) return d.error;
  let body = {}; try { body = await req.json(); } catch {}
  const code = catText(body && body.barcode, 40);
  if (!CATALOG_CODE.test(code)) return fail(400, "invalid", "Bad barcode.");
  const { results } = await env.DB.prepare("SELECT name_en, name_bn, size, mrp, category, at FROM catalog_votes WHERE barcode = ? ORDER BY at DESC LIMIT 200").bind(code).all();
  if (!results.length) return json({ item: null });
  // per field: the value most shops agree on (ties: the most recent)
  const best = (f) => { const m = new Map(); for (const r of results) { const v = r[f]; if (v === "" || v === 0 || v == null) continue; const k = typeof v === "string" ? v.toLowerCase() : v; const e = m.get(k) || { v, n: 0 }; e.n++; m.set(k, e); } let b = null; for (const e of m.values()) if (!b || e.n > b.n) b = e; return b; };
  const en = best("name_en"), bn = best("name_bn");
  if (!en && !bn) return json({ item: null });
  const g = (f) => { const b = best(f); return b ? b.v : (f === "mrp" ? 0 : ""); };
  return json({ item: { barcode: code, name_en: en ? en.v : "", name_bn: bn ? bn.v : "", size: g("size"), mrp: g("mrp"), category: g("category"), confirmations: Math.max(en ? en.n : 0, bn ? bn.n : 0), shops: results.length } });
}
async function catalogShare(req, env) {
  const d = await catalogDevice(req, env); if (d.error) return d.error;
  let body = {}; try { body = await req.json(); } catch {}
  const it = (body && body.item) || {};
  const code = catText(it.barcode, 40), en = catText(it.name_en, 120), bn = catText(it.name_bn, 120);
  if (!CATALOG_CODE.test(code) || (!en && !bn)) return fail(400, "invalid", "A barcode and a name are needed.");
  const mrp = Math.max(0, Math.min(10000000, Math.round(Number(it.mrp) || 0)));
  const now = Date.now();
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM catalog_votes WHERE voter = ? AND at > ?").bind(d.voter, now - DAY).first();
  if (n && n.n >= 1000) return fail(429, "busy", "Too many products shared today.");
  await env.DB.prepare(`INSERT INTO catalog_votes (barcode, voter, name_en, name_bn, size, mrp, category, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(barcode, voter) DO UPDATE SET name_en = excluded.name_en, name_bn = excluded.name_bn, size = excluded.size, mrp = excluded.mrp, category = excluded.category, at = excluded.at`)
    .bind(code, d.voter, en, bn, catText(it.size, 20), mrp, catText(it.category, 40), now).run();
  return json({ ok: true });
}

async function profile(req, env) {
  const row = await deviceFromToken(req, env);
  if (!row || row.revoked) return fail(401, "device_revoked", "This device was removed from the shop account.");
  let body = {};
  try { body = await req.json(); } catch {}
  if (!body || typeof body !== "object") body = {};
  const set = [], vals = [];
  if (body.shopName !== undefined) {
    const v = String(body.shopName).trim().slice(0, 120);
    if (!v) return fail(400, "invalid", "Shop name cannot be empty.");
    set.push("name = ?"); vals.push(v);
  }
  if (body.ownerName !== undefined) {
    const v = String(body.ownerName).trim().slice(0, 80);
    if (!v) return fail(400, "invalid", "Owner name cannot be empty.");
    set.push("owner_name = ?"); vals.push(v);
  }
  if (body.address !== undefined) { set.push("address = ?"); vals.push(String(body.address).trim().slice(0, 200)); }
  if (body.extraPhone !== undefined) { set.push("extra_phone = ?"); vals.push(String(body.extraPhone).trim().slice(0, 20)); }
  if (set.length) {
    vals.push(row.id);
    await env.DB.prepare("UPDATE shops SET " + set.join(", ") + " WHERE id = ?").bind(...vals).run();
  }
  const s = await env.DB.prepare("SELECT * FROM shops WHERE id = ?").bind(row.id).first();
  return json(profileInfo(s));
}

// ---------- app updates (APK stored in R2) ----------
const LINK_TTL = 24 * 3600000;           // download links work for 24 hours
const MAX_APK = 95 * 1024 * 1024;        // Cloudflare Free accepts uploads up to 100 MB
const apkName = (build) => `FaceLedger-b${String(build).padStart(3, "0")}.apk`;
const apkKey = (build) => `apk/${apkName(build)}`;

let linkKeyPromise;
function linkKey(env) {
  if (!linkKeyPromise)
    linkKeyPromise = getKeys(env).then((k) => crypto.subtle.digest("SHA-256", enc.encode("faceledger-dl|" + k.seedB64)))
      .then((raw) => crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]));
  return linkKeyPromise;
}
async function linkSig(env, build, exp) {
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", await linkKey(env), enc.encode(build + "." + exp))));
}
async function signedLink(env, origin, build) {
  const exp = Date.now() + LINK_TTL;
  return `${origin}/dl/${build}/${apkName(build)}?e=${exp}&s=${await linkSig(env, build, exp)}`;
}

const NO_UPDATE = { build: 0, name: "", notes: "", url: "", size: 0 };

// ---------- app updates from GitHub Releases (no storage needed) ----------
// You keep publishing releases on GitHub (tag "build-123", file "FaceLedger-b123....apk").
// Shops never talk to GitHub: this server reads the release list and passes the APK through,
// and only to devices with a valid login. For a private repo, add a GITHUB_TOKEN secret.
const GH_TTL = 10 * 60000; // re-read the release list at most every 10 minutes
const getSetting = async (env, k) => { const r = await env.DB.prepare("SELECT v FROM settings WHERE k = ?").bind(k).first(); return r ? r.v : null; };
const setSetting = (env, k, v) => env.DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES (?, ?)").bind(k, v).run();
const ghHeaders = (env, accept) => {
  const h = { "user-agent": "faceledger-licence-server", accept: accept || "application/vnd.github+json" };
  if (env.GITHUB_TOKEN) h.authorization = "Bearer " + env.GITHUB_TOKEN.trim();
  return h;
};
// Same rules the app used when it read GitHub itself.
function parseGhReleases(list) {
  const out = [];
  for (const n of Array.isArray(list) ? list : []) {
    if (!n || n.draft || n.prerelease) continue;
    const tag = /^build-0*(\d+)$/i.exec(n.tag_name || "");
    const asset = (n.assets || []).find((a) => /^FaceLedger-b\d+.*\.apk$/i.test(a.name || "") && !/keygen/i.test(a.name || ""));
    if (!tag || !asset) continue;
    out.push({ build: parseInt(tag[1], 10), name: n.name || n.tag_name || "", notes: String(n.body || "").slice(0, 3000),
      size: asset.size || 0, assetId: asset.id, url: asset.browser_download_url, at: Date.parse(n.published_at || "") || 0 });
  }
  return out.sort((a, b) => b.build - a.build);
}
async function ghReleases(env, force) {
  const repo = await getSetting(env, "gh_repo");
  if (!repo) return { repo: "", list: [], at: 0, error: "" };
  let cache = null;
  try { cache = JSON.parse((await getSetting(env, "gh_cache")) || "null"); } catch {}
  if (cache && cache.repo !== repo) cache = null;
  if (cache && !force && Date.now() - cache.at < GH_TTL) return cache;
  let error = "";
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=15`, { headers: ghHeaders(env) });
    if (r.ok) {
      const fresh = { repo, list: parseGhReleases(await r.json()), at: Date.now(), error: "" };
      await setSetting(env, "gh_cache", JSON.stringify(fresh));
      return fresh;
    }
    error = r.status === 404 ? "GitHub cannot find that repository (if it is private, the GITHUB_TOKEN secret is missing or wrong)"
      : r.status === 401 ? "GitHub rejected the GITHUB_TOKEN" : r.status === 403 || r.status === 429 ? "GitHub is limiting requests right now" : "GitHub error " + r.status;
  } catch (e) { error = "Could not reach GitHub"; }
  // GitHub unavailable: keep serving the last list we saw, and wait 2 minutes before asking again.
  const kept = { repo, list: cache ? cache.list : [], at: Date.now() - GH_TTL + 120000, error };
  await setSetting(env, "gh_cache", JSON.stringify(kept));
  return kept;
}
async function ghDownload(req, env, build) {
  const rel = (await ghReleases(env)).list.find((x) => x.build === build);
  if (!rel) return fail(404, "not_found", "Not found");
  const pass = {};
  if (req.headers.has("range")) pass.range = req.headers.get("range");
  let r;
  if (env.GITHUB_TOKEN) {
    // Private repo: ask the API for the file; it answers with a short-lived link we then fetch without the token.
    const repo = await getSetting(env, "gh_repo");
    const a = await fetch(`https://api.github.com/repos/${repo}/releases/assets/${rel.assetId}`, { headers: ghHeaders(env, "application/octet-stream"), redirect: "manual" });
    const loc = a.headers.get("location");
    r = loc ? await fetch(loc, { headers: pass }) : a;
  } else {
    r = await fetch(rel.url, { headers: pass });
  }
  if (!r.ok && r.status !== 206) return fail(502, "upstream", "The update file is not available right now. Try again later.");
  const h = {
    "content-type": "application/vnd.android.package-archive",
    "content-disposition": `attachment; filename="${apkName(build)}"`,
    "accept-ranges": "bytes",
    "cache-control": "private, no-store",
  };
  for (const k of ["content-length", "content-range", "etag"]) if (r.headers.get(k)) h[k] = r.headers.get(k);
  return new Response(req.method === "HEAD" ? null : r.body, { status: r.status, headers: h });
}

// Latest published build, in the shape the app's update dialog already uses.
async function updateInfo(req, env) {
  const row = await deviceFromToken(req, env);
  if (!row || row.revoked) return fail(401, "device_revoked", "This device was removed from the shop account.");
  let rel = env.APK ? await env.DB.prepare("SELECT * FROM releases WHERE published = 1 ORDER BY build DESC LIMIT 1").first() : null;
  if (!rel) rel = (await ghReleases(env)).list[0];
  if (!rel) return json(NO_UPDATE);
  return json({
    build: rel.build, name: rel.name, notes: rel.notes, size: rel.size,
    url: await signedLink(env, new URL(req.url).origin, rel.build),
  });
}

async function download(req, env, build, url) {
  const exp = +url.searchParams.get("e") || 0;
  const sig = url.searchParams.get("s") || "";
  if (exp < Date.now() || !safeEqual(sig, await linkSig(env, build, exp)))
    return fail(403, "link_expired", "This download link has expired. Check for updates again in the app.");
  const rel = env.APK ? await env.DB.prepare("SELECT * FROM releases WHERE build = ?").bind(build).first() : null;
  if (!rel) return ghDownload(req, env, build);
  const wantsRange = req.headers.has("range");
  const obj = await env.APK.get(rel.r2_key, wantsRange ? { range: req.headers } : undefined);
  if (!obj) return fail(404, "not_found", "File missing");
  const h = {
    "content-type": "application/vnd.android.package-archive",
    "content-disposition": `attachment; filename="${apkName(build)}"`,
    "accept-ranges": "bytes",
    "cache-control": "private, no-store",
    etag: obj.httpEtag,
  };
  if (wantsRange && obj.range && obj.range.length != null && obj.range.length < obj.size) {
    const off = obj.range.offset || 0;
    h["content-range"] = `bytes ${off}-${off + obj.range.length - 1}/${obj.size}`;
    h["content-length"] = String(obj.range.length);
    return new Response(obj.body, { status: 206, headers: h });
  }
  h["content-length"] = String(obj.size);
  return new Response(req.method === "HEAD" ? null : obj.body, { headers: h });
}

// Admin: PUT /admin/api/releases?build=99&name=1.2.3&notes=...&draft=0   (body = the APK file)
async function uploadRelease(req, env, url) {
  if (!env.APK) return fail(503, "no_storage", "Storage is not connected. In Cloudflare, add an R2 bucket binding named APK to this Worker.");
  const build = parseInt(url.searchParams.get("build"), 10);
  if (!(build > 0 && build < 1e6)) return fail(400, "invalid", "Build number is required (e.g. 99)");
  const len = +req.headers.get("content-length") || 0;
  if (len < 100000) return fail(400, "invalid", "That file is too small to be the APK");
  if (len > MAX_APK) return fail(413, "too_large", "APK is over 95 MB \u2014 too big for the free plan upload");
  if (!req.body) return fail(400, "invalid", "No file received");
  const obj = await env.APK.put(apkKey(build), req.body, {
    httpMetadata: { contentType: "application/vnd.android.package-archive" },
  });
  const rel = {
    build,
    name: String(url.searchParams.get("name") || "").slice(0, 60) || "build " + build,
    notes: String(url.searchParams.get("notes") || "").slice(0, 3000),
    r2_key: apkKey(build),
    size: obj.size,
    published: url.searchParams.get("draft") === "1" ? 0 : 1,
  };
  await env.DB.prepare(
    `INSERT INTO releases (build, name, notes, r2_key, size, published, uploaded_at) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(build) DO UPDATE SET name=excluded.name, notes=excluded.notes, r2_key=excluded.r2_key,
       size=excluded.size, published=excluded.published, uploaded_at=excluded.uploaded_at`
  ).bind(rel.build, rel.name, rel.notes, rel.r2_key, rel.size, rel.published, Date.now()).run();
  return json({ release: rel });
}

// ---------- admin API ----------
const hasAdminSecret = (env) => !!(env.ADMIN_TOKEN && env.ADMIN_TOKEN.length >= 16);
const adminPw = (env) => env.DB.prepare("SELECT v FROM settings WHERE k = 'admin_pw'").first();
// Who is asking: the owner (admin password) or a staff login ("staff:<username>:<password>").
async function whoIs(req, env) {
  const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") || "");
  if (!m) return null;
  const t = m[1];
  if (t.startsWith("staff:")) {
    const i = t.indexOf(":", 6);
    if (i < 0) return null;
    const s = await env.DB.prepare("SELECT * FROM staff WHERE username = ?").bind(t.slice(6, i).toLowerCase()).first();
    const now = Date.now();
    if (!s || !s.active || s.fail_until > now) return null;
    if (!(await checkPassword(t.slice(i + 1), s.pw_hash))) {
      const fails = s.fail_count + 1;
      await env.DB.prepare("UPDATE staff SET fail_count = ?, fail_until = ? WHERE id = ?").bind(fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? now + LOCK_MS : 0, s.id).run();
      return null;
    }
    if (s.fail_count) await env.DB.prepare("UPDATE staff SET fail_count = 0, fail_until = 0 WHERE id = ?").bind(s.id).run();
    return { role: "staff", name: s.name || s.username };
  }
  if (hasAdminSecret(env)) return safeEqual(t, env.ADMIN_TOKEN) ? { role: "owner", name: "Owner" } : null;
  const row = await adminPw(env);
  if (!row) return null;
  const [salt, hash] = row.v.split(":");
  return safeEqual(await sha256(salt + t), hash) ? { role: "owner", name: "Owner" } : null;
}
// What a staff login may do. Everything else is for the owner only.
const STAFF_MAY = [
  ["GET", /^\/admin\/api\/(me|dashboard|shops|prices)$/],
  ["GET", /^\/admin\/api\/shops\/[\w-]+$/],
  ["POST", /^\/admin\/api\/shops$/],
  ["POST", /^\/admin\/api\/shops\/[\w-]+\/extend$/],
];
const logIt = (env, who, action, shop, detail) =>
  env.DB.prepare("INSERT INTO log (at, actor, action, shop_id, shop_name, detail) VALUES (?,?,?,?,?,?)")
    .bind(Date.now(), who.name, action, shop ? shop.id : "", shop ? shop.name : "", String(detail || "").slice(0, 300)).run();

// Times are shown and grouped in Bangladesh time (UTC+6).
const TZ = 6 * 3600000;
const dhaka = (t) => new Date(t + TZ).toISOString().slice(0, 16).replace("T", " ");
const DEFAULT_REMIND = "Dear {shop}, your FaceLedger subscription ends on {date}. Please renew to keep using the app. Thank you.";
const PERIODS = [30, 90, 180, 365];
async function getPrices(env) {
  let p = {};
  try { p = JSON.parse((await getSetting(env, "prices")) || "{}"); } catch {}
  const out = {};
  for (const plan of Object.keys(PLANS)) { out[plan] = {}; for (const d of PERIODS) out[plan][d] = Math.max(0, Math.round(+((p[plan] || {})[d]) || 0)); }
  return out;
}
// Excel would turn a bare number into 8.8E+12 or drop the leading 0, so write it as 01711-000001.
const xlPhone = (p) => { const d = String(p || "").replace("+88", ""); return d.length === 11 ? d.slice(0, 5) + "-" + d.slice(5) : d; };
const csvCell = (v) => { let t = String(v == null ? "" : v); if (/^[=+\-@]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
const csv = (rows) => "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
const csvFile = (name, rows) => new Response(csv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store", ...CORS } });

async function admin(req, env, path) {
  // First visit: no password yet -> the admin page asks you to create one.
  if (path === "/admin/api/state" && req.method === "GET")
    return json({ needsSetup: !hasAdminSecret(env) && !(await adminPw(env)) });
  if (path === "/admin/api/setup" && req.method === "POST") {
    if (hasAdminSecret(env) || (await adminPw(env))) return fail(403, "already_set", "The admin password is already set");
    const pw = String((await req.json().catch(() => ({}))).password || "");
    if (pw.length < 10) return fail(400, "invalid", "Use at least 10 characters");
    const salt = b64url(rand(16));
    const r = await env.DB.prepare("INSERT OR IGNORE INTO settings (k, v) VALUES ('admin_pw', ?)").bind(salt + ":" + (await sha256(salt + pw))).run();
    if (!r.meta || !r.meta.changes) return fail(403, "already_set", "The admin password is already set");
    return json({ ok: true });
  }
  const who = await whoIs(req, env);
  if (!who) return fail(401, "unauthorized", "Wrong password");
  const owner = who.role === "owner";
  if (!owner && !STAFF_MAY.some(([m0, re]) => m0 === req.method && re.test(path)))
    return fail(403, "owner_only", "Only the owner can do this.");
  const DB = env.DB;
  const url0 = new URL(req.url);
  if (path === "/admin/api/config" && req.method === "GET")
    return json({ serverUrl: new URL(req.url).origin, licencePublicKey: (await getKeys(env)).pub, storage: !!env.APK });
  if (path === "/admin/api/releases" && req.method === "PUT") return uploadRelease(req, env, new URL(req.url));
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const now = Date.now();
  let m;

  if (path === "/admin/api/me" && req.method === "GET") return json({ role: who.role, name: who.name });
  if (path === "/admin/api/usage" && req.method === "GET") return json(await usageReport(env)); // (not in STAFF_MAY: owner only)

  if (path === "/admin/api/dashboard" && req.method === "GET") {
    const d = new Date(now + TZ), y = d.getUTCFullYear(), mo = d.getUTCMonth();
    const month0 = Date.UTC(y, mo, 1) - TZ, last0 = Date.UTC(y, mo - 1, 1) - TZ, day0 = Date.UTC(y, mo, d.getUTCDate()) - TZ;
    const c = await DB.prepare(
      `SELECT COUNT(*) total,
        SUM(CASE WHEN suspended = 0 AND valid_until >= ?1 THEN 1 ELSE 0 END) active,
        SUM(CASE WHEN suspended = 0 AND valid_until >= ?1 AND valid_until < ?2 THEN 1 ELSE 0 END) expiring,
        SUM(CASE WHEN suspended = 0 AND valid_until < ?1 THEN 1 ELSE 0 END) expired,
        SUM(CASE WHEN suspended = 1 THEN 1 ELSE 0 END) suspended,
        SUM(CASE WHEN source = 'signup' AND created_at >= ?3 THEN 1 ELSE 0 END) signups
       FROM shops`
    ).bind(now, now + 7 * DAY, now - 7 * DAY).first();
    const out = { counts: { total: c.total || 0, active: c.active || 0, expiring: c.expiring || 0, expired: c.expired || 0, suspended: c.suspended || 0, signups: c.signups || 0 } };
    if (owner) {
      const inc = await DB.prepare(
        `SELECT SUM(CASE WHEN at >= ?1 THEN amount ELSE 0 END) month, SUM(CASE WHEN at >= ?2 AND at < ?1 THEN amount ELSE 0 END) last,
                SUM(CASE WHEN at >= ?3 THEN amount ELSE 0 END) today, SUM(CASE WHEN at >= ?1 THEN 1 ELSE 0 END) n FROM payments WHERE at >= ?2`
      ).bind(month0, last0, day0).first();
      out.income = { month: inc.month || 0, last: inc.last || 0, today: inc.today || 0, payments: inc.n || 0 };
      out.recent = (await DB.prepare("SELECT p.id, p.at, p.amount, p.method, p.days, p.actor, p.shop_id, s.name shop FROM payments p JOIN shops s ON s.id = p.shop_id ORDER BY p.at DESC LIMIT 8").all()).results;
    }
    return json(out);
  }

  // Prices per plan and period, and the renewal reminder text
  if (path === "/admin/api/prices" && req.method === "GET")
    return json({ prices: await getPrices(env), periods: PERIODS, remind: (await getSetting(env, "remind_msg")) || DEFAULT_REMIND });
  if (path === "/admin/api/prices" && req.method === "POST") {
    const clean = {};
    for (const plan of Object.keys(PLANS)) { clean[plan] = {}; for (const d of PERIODS) clean[plan][d] = Math.max(0, Math.min(10000000, Math.round(+((body.prices || {})[plan] || {})[d] || 0))); }
    await setSetting(env, "prices", JSON.stringify(clean));
    await setSetting(env, "remind_msg", String(body.remind || "").trim().slice(0, 600) || DEFAULT_REMIND);
    await logIt(env, who, "Changed prices or reminder text");
    return json({ ok: true });
  }

  // Staff logins (helpers who can add and renew shops only)
  if (path === "/admin/api/staff" && req.method === "GET")
    return json({ staff: (await DB.prepare("SELECT id, username, name, active, created_at FROM staff ORDER BY created_at").all()).results });
  if (path === "/admin/api/staff" && req.method === "POST") {
    const username = String(body.username || "").trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return fail(400, "invalid", "Username: 3-30 letters, numbers, dot, dash or underscore");
    if (await DB.prepare("SELECT 1 FROM staff WHERE username = ?").bind(username).first()) return fail(409, "taken", "That username is already used");
    const password = newPassword();
    await DB.prepare("INSERT INTO staff (id, username, name, pw_hash, created_at) VALUES (?,?,?,?,?)").bind(uuid(), username, String(body.name || "").trim().slice(0, 60), await hashPassword(password), now).run();
    await logIt(env, who, "Added staff login", null, username);
    return json({ username, password });
  }
  if ((m = /^\/admin\/api\/staff\/([\w-]+)\/(reset|toggle|delete)$/.exec(path)) && req.method === "POST") {
    const st = await DB.prepare("SELECT * FROM staff WHERE id = ?").bind(m[1]).first();
    if (!st) return fail(404, "not_found", "Staff login not found");
    if (m[2] === "reset") {
      const password = newPassword();
      await DB.prepare("UPDATE staff SET pw_hash = ?, fail_count = 0, fail_until = 0 WHERE id = ?").bind(await hashPassword(password), st.id).run();
      await logIt(env, who, "Reset staff password", null, st.username);
      return json({ username: st.username, password });
    }
    if (m[2] === "toggle") await DB.prepare("UPDATE staff SET active = ? WHERE id = ?").bind(st.active ? 0 : 1, st.id).run();
    else await DB.prepare("DELETE FROM staff WHERE id = ?").bind(st.id).run();
    await logIt(env, who, m[2] === "delete" ? "Deleted staff login" : st.active ? "Switched staff login off" : "Switched staff login on", null, st.username);
    return json({ ok: true });
  }

  // Activity log
  if (path === "/admin/api/log" && req.method === "GET") {
    const before = +url0.searchParams.get("before") || 9e15;
    return json({ log: (await DB.prepare("SELECT id, at, actor, action, shop_id, shop_name, detail FROM log WHERE id < ? ORDER BY id DESC LIMIT 100").bind(before).all()).results });
  }

  // Excel downloads
  if (path === "/admin/api/export/shops.csv" && req.method === "GET") {
    const { results } = await DB.prepare(
      `SELECT s.*, (SELECT COUNT(*) FROM devices d WHERE d.shop_id = s.id AND d.revoked = 0) devices,
              (SELECT COALESCE(SUM(amount), 0) FROM payments p WHERE p.shop_id = s.id) paid FROM shops s ORDER BY s.created_at`
    ).all();
    const rows = [["Shop", "Owner", "Mobile", "Plan", "Valid until", "Status", "Devices", "Max devices", "Total paid", "Created", "How created", "Notes"]];
    for (const r of results) rows.push([r.name, r.owner_name || "", xlPhone(r.phone), r.plan, dhaka(r.valid_until).slice(0, 10),
      r.suspended ? "Suspended" : r.valid_until < now ? "Expired" : "Active", r.devices, r.max_devices, r.paid, dhaka(r.created_at), r.source === "signup" ? "Signed up in app" : "Added by admin", r.notes]);
    await logIt(env, who, "Downloaded shops list");
    return csvFile("faceledger-shops-" + dhaka(now).slice(0, 10) + ".csv", rows);
  }
  if (path === "/admin/api/export/payments.csv" && req.method === "GET") {
    const { results } = await DB.prepare("SELECT p.*, s.name shop, s.phone FROM payments p JOIN shops s ON s.id = p.shop_id ORDER BY p.at").all();
    const rows = [["Date", "Shop", "Mobile", "Amount", "Method", "Transaction ID", "Days added", "Taken by", "Note"]];
    for (const r of results) rows.push([dhaka(r.at), r.shop, xlPhone(r.phone), r.amount, r.method, r.ref, r.days, r.actor, r.note]);
    await logIt(env, who, "Downloaded payments list");
    return csvFile("faceledger-payments-" + dhaka(now).slice(0, 10) + ".csv", rows);
  }

  // Remove a payment entered by mistake (and take its days back off the shop)
  if ((m = /^\/admin\/api\/payments\/([\w-]+)\/delete$/.exec(path)) && req.method === "POST") {
    const p = await DB.prepare("SELECT p.*, s.name shop, s.valid_until FROM payments p JOIN shops s ON s.id = p.shop_id WHERE p.id = ?").bind(m[1]).first();
    if (!p) return fail(404, "not_found", "Payment not found");
    const stmts = [DB.prepare("DELETE FROM payments WHERE id = ?").bind(p.id)];
    if (body.rollback !== false) stmts.push(DB.prepare("UPDATE shops SET valid_until = ? WHERE id = ?").bind(p.valid_until - p.days * DAY, p.shop_id));
    await DB.batch(stmts);
    await logIt(env, who, "Removed payment", { id: p.shop_id, name: p.shop }, `${p.amount} taka, ${p.days} days` + (body.rollback !== false ? " (days taken back)" : ""));
    return json({ ok: true });
  }

  // Delete a shop completely (test or junk accounts). Its devices and payments go too.
  if ((m = /^\/admin\/api\/shops\/([\w-]+)\/delete$/.exec(path)) && req.method === "POST") {
    const shop = await DB.prepare("SELECT * FROM shops WHERE id = ?").bind(m[1]).first();
    if (!shop) return fail(404, "not_found", "Shop not found");
    if (String(body.confirm || "").trim().toLowerCase() !== shop.name.trim().toLowerCase()) return fail(400, "confirm", "Type the shop name exactly to delete it.");
    const t = await DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount), 0) paid FROM payments WHERE shop_id = ?").bind(shop.id).first();
    await DB.batch([
      DB.prepare("DELETE FROM devices WHERE shop_id = ?").bind(shop.id),
      DB.prepare("DELETE FROM payments WHERE shop_id = ?").bind(shop.id),
      DB.prepare("DELETE FROM shops WHERE id = ?").bind(shop.id),
    ]);
    await logIt(env, who, "Deleted shop", shop, `${shop.phone || ""}; ${t.n} payments, ${t.paid} taka removed`);
    return json({ ok: true });
  }

  // Change the admin password (you must already be logged in with the current one).
  if (path === "/admin/api/password" && req.method === "POST") {
    if (hasAdminSecret(env)) return fail(400, "managed", "This password is set in Cloudflare as the ADMIN_TOKEN secret. Change it there.");
    const np = String(body.newPassword || "");
    if (np.length < 10) return fail(400, "invalid", "Use at least 10 characters");
    const salt = b64url(rand(16));
    await DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('admin_pw', ?)").bind(salt + ":" + (await sha256(salt + np))).run();
    await logIt(env, who, "Changed the admin password");
    return json({ ok: true });
  }

  if (path === "/admin/api/shops" && req.method === "GET") {
    // Owner also gets how much each shop paid this month / today, so the money tiles can filter the list.
    const dt = new Date(now + TZ);
    const month0 = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), 1) - TZ;
    const day0 = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()) - TZ;
    const money = owner
      ? ", (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.shop_id = s.id AND p.at >= " + month0 + ") paid_m" +
        ", (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.shop_id = s.id AND p.at >= " + day0 + ") paid_d"
      : "";
    const { results } = await DB.prepare(
      "SELECT s.id, s.code, s.phone, s.owner_name, s.source, s.name, s.plan, s.valid_until, s.max_devices, s.suspended, s.notes, s.created_at," +
      " (SELECT COUNT(*) FROM devices d WHERE d.shop_id = s.id AND d.revoked = 0) devices," +
      " (SELECT MAX(last_seen) FROM devices d WHERE d.shop_id = s.id) last_seen" + money +
      " FROM shops s ORDER BY s.created_at DESC"
    ).all();
    return json({ shops: results, now });
  }

  if (path === "/admin/api/shops" && req.method === "POST") {
    const name = String(body.name || "").trim().slice(0, 120);
    if (!name) return fail(400, "invalid", "Shop name is required");
    const phone = normPhone(body.phone);
    if (!phone) return fail(400, "invalid", "A valid Bangladesh mobile number is required (01XXXXXXXXX)");
    if (await DB.prepare("SELECT 1 FROM shops WHERE phone = ?").bind(phone).first())
      return fail(409, "phone_taken", "This mobile number already has an account");
    const plan = PLANS[body.plan] ? body.plan : "basic";
    const days = Math.max(1, Math.min(3660, +body.days || 14));
    const password = newPassword();
    const shop = {
      id: uuid(), code: newShopCode(), phone, name, plan,
      owner_name: String(body.ownerName || "").trim().slice(0, 80),
      valid_until: now + days * DAY,
      max_devices: Math.max(1, Math.min(50, +body.maxDevices || 1)),
      notes: String(body.notes || "").slice(0, 500),
    };
    await DB.prepare(
      "INSERT INTO shops (id, code, phone, name, owner_name, plan, valid_until, max_devices, key_hash, pw_hash, notes, created_at) VALUES (?,?,?,?,?,?,?,?,'',?,?,?)"
    ).bind(shop.id, shop.code, shop.phone, shop.name, shop.owner_name, shop.plan, shop.valid_until, shop.max_devices,
      await hashPassword(password), shop.notes, now).run();
    await logIt(env, who, "Added shop", shop, `${phone}, ${plan}, ${days} days`);
    return json({ shop, password });
  }

  if ((m = /^\/admin\/api\/shops\/([\w-]+)$/.exec(path)) && req.method === "GET") {
    const shop = await DB.prepare("SELECT * FROM shops WHERE id = ?").bind(m[1]).first();
    if (!shop) return fail(404, "not_found", "Shop not found");
    delete shop.key_hash; delete shop.pw_hash;
    const devices = (await DB.prepare("SELECT id, name, app_version, created_at, last_seen, revoked FROM devices WHERE shop_id = ? ORDER BY created_at DESC").bind(m[1]).all()).results;
    const payments = (await DB.prepare("SELECT * FROM payments WHERE shop_id = ? ORDER BY at DESC LIMIT 100").bind(m[1]).all()).results;
    return json({ shop, devices, payments });
  }

  if ((m = /^\/admin\/api\/shops\/([\w-]+)\/update$/.exec(path)) && req.method === "POST") {
    const shop = await DB.prepare("SELECT * FROM shops WHERE id = ?").bind(m[1]).first();
    if (!shop) return fail(404, "not_found", "Shop not found");
    let phone = shop.phone;
    if (body.phone != null && normPhone(body.phone) !== shop.phone) {
      phone = normPhone(body.phone);
      if (!phone) return fail(400, "invalid", "A valid Bangladesh mobile number is required (01XXXXXXXXX)");
      if (await DB.prepare("SELECT 1 FROM shops WHERE phone = ? AND id != ?").bind(phone, shop.id).first())
        return fail(409, "phone_taken", "This mobile number already has an account");
    }
    const upd = {
      name: body.name != null ? String(body.name).trim().slice(0, 120) || shop.name : shop.name,
      owner_name: body.ownerName != null ? String(body.ownerName).trim().slice(0, 80) : shop.owner_name,
      plan: PLANS[body.plan] ? body.plan : shop.plan,
      max_devices: body.maxDevices != null ? Math.max(1, Math.min(50, +body.maxDevices || 1)) : shop.max_devices,
      suspended: body.suspended != null ? (body.suspended ? 1 : 0) : shop.suspended,
      notes: body.notes != null ? String(body.notes).slice(0, 500) : shop.notes,
      valid_until: body.validUntil != null && +body.validUntil > 0 ? +body.validUntil : shop.valid_until,
    };
    await DB.prepare("UPDATE shops SET phone=?, name=?, owner_name=?, plan=?, max_devices=?, suspended=?, notes=?, valid_until=? WHERE id=?")
      .bind(phone, upd.name, upd.owner_name, upd.plan, upd.max_devices, upd.suspended, upd.notes, upd.valid_until, m[1]).run();
    const ch = [];
    if (upd.suspended !== shop.suspended) ch.push(upd.suspended ? "suspended" : "unsuspended");
    if (upd.plan !== shop.plan) ch.push("plan " + shop.plan + " to " + upd.plan);
    if (upd.valid_until !== shop.valid_until) ch.push("expiry set to " + dhaka(upd.valid_until).slice(0, 10));
    if (phone !== shop.phone) ch.push("mobile number changed to " + phone);
    if (upd.max_devices !== shop.max_devices) ch.push("devices " + shop.max_devices + " to " + upd.max_devices);
    if (upd.name !== shop.name) ch.push("renamed from " + shop.name);
    await logIt(env, who, "Edited shop", { id: shop.id, name: upd.name }, ch.join(", ") || "details");
    return json({ ok: true });
  }

  // Record a payment and extend: counts from today if already expired, else from current expiry.
  if ((m = /^\/admin\/api\/shops\/([\w-]+)\/extend$/.exec(path)) && req.method === "POST") {
    const shop = await DB.prepare("SELECT * FROM shops WHERE id = ?").bind(m[1]).first();
    if (!shop) return fail(404, "not_found", "Shop not found");
    const days = Math.round(+body.days || 0);
    if (days < 1 || days > 3660) return fail(400, "invalid", "Days must be 1\u20133660");
    const newUntil = Math.max(now, shop.valid_until) + days * DAY;
    await DB.batch([
      DB.prepare("UPDATE shops SET valid_until = ? WHERE id = ?").bind(newUntil, shop.id),
      DB.prepare("INSERT INTO payments (id, shop_id, amount, method, ref, days, new_until, note, at, actor) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(uuid(), shop.id, Math.max(0, Math.round(+body.amount || 0)), String(body.method || "").slice(0, 20),
          String(body.ref || "").slice(0, 60), days, newUntil, String(body.note || "").slice(0, 200), now, who.name),
    ]);
    await logIt(env, who, "Renewed", shop, `+${days} days, ${Math.max(0, Math.round(+body.amount || 0))} taka ${String(body.method || "").slice(0, 20)}`);
    return json({ ok: true, validUntil: newUntil });
  }

  // Forgot password (support reset): set the password you type, or let the server make one.
  if ((m = /^\/admin\/api\/shops\/([\w-]+)\/reset-password$/.exec(path)) && req.method === "POST") {
    const chosen = String(body.password || "").trim();
    if (chosen && chosen.length < MIN_PW) return fail(400, "invalid", `The password needs at least ${MIN_PW} characters.`);
    const password = chosen || newPassword();
    const r = await DB.prepare("UPDATE shops SET pw_hash = ?, fail_count = 0, fail_until = 0 WHERE id = ?").bind(await hashPassword(password), m[1]).run();
    if (!r.meta || !r.meta.changes) return fail(404, "not_found", "Shop not found");
    await logIt(env, who, "Reset shop password", await DB.prepare("SELECT id, name FROM shops WHERE id = ?").bind(m[1]).first());
    return json({ password });
  }

  // Reset device: unbind the shop's current device(s) so the owner can log in on a new phone. Owner-only.
  if ((m = /^\/admin\/api\/shops\/([\w-]+)\/reset-device$/.exec(path)) && req.method === "POST") {
    const shop = await DB.prepare("SELECT id, name FROM shops WHERE id = ?").bind(m[1]).first();
    if (!shop) return fail(404, "not_found", "Shop not found");
    const r = await DB.prepare("UPDATE devices SET revoked = 1 WHERE shop_id = ? AND revoked = 0").bind(shop.id).run();
    const n = (r.meta && r.meta.changes) || 0;
    await logIt(env, who, "Reset device", shop, n + " device(s) cleared");
    return json({ ok: true, cleared: n });
  }

  if ((m = /^\/admin\/api\/devices\/([\w-]+)\/(revoke|restore)$/.exec(path)) && req.method === "POST") {
    await DB.prepare("UPDATE devices SET revoked = ? WHERE id = ?").bind(m[2] === "revoke" ? 1 : 0, m[1]).run();
    const dv = await DB.prepare("SELECT d.name dname, s.id, s.name FROM devices d JOIN shops s ON s.id = d.shop_id WHERE d.id = ?").bind(m[1]).first();
    if (dv) await logIt(env, who, m[2] === "revoke" ? "Removed device" : "Restored device", dv, dv.dname);
    return json({ ok: true });
  }

  // Self signup settings
  if (path === "/admin/api/signup" && req.method === "GET") {
    const since = now - DAY;
    const n = await DB.prepare("SELECT COUNT(*) n FROM signups WHERE at > ?").bind(since).first();
    return json({ ...(await signupSettings(env)), last24h: n.n, perIp: SIGNUP_PER_IP, perDay: SIGNUP_PER_DAY });
  }
  if (path === "/admin/api/signup" && req.method === "POST") {
    await DB.batch([
      DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('signup_on', ?)").bind(body.on ? "1" : "0"),
      DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('signup_days', ?)").bind(String(Math.max(1, Math.min(365, Math.round(+body.days || 14))))),
      DB.prepare("INSERT OR REPLACE INTO settings (k, v) VALUES ('signup_plan', ?)").bind(PLANS[body.plan] ? body.plan : "basic"),
    ]);
    await logIt(env, who, "Changed sign-up settings", null, (body.on ? "on" : "off") + ", " + (+body.days || 14) + " days, " + (PLANS[body.plan] ? body.plan : "basic"));
    return json({ ok: true });
  }

  // Updates from GitHub
  if (path === "/admin/api/github" && req.method === "GET") {
    const g = await ghReleases(env, url0.searchParams.get("refresh") === "1");
    const origin = url0.origin;
    const list = [];
    for (const r of g.list) list.push({ build: r.build, name: r.name, notes: r.notes, size: r.size, at: r.at, url: await signedLink(env, origin, r.build) });
    return json({ repo: g.repo, hasToken: !!env.GITHUB_TOKEN, storage: !!env.APK, checkedAt: g.at, error: g.error, releases: list });
  }
  if (path === "/admin/api/github" && req.method === "POST") {
    const repo = String(body.repo || "").trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/+$/, "");
    if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) return fail(400, "invalid", "Write it as owner/name, for example IRSUP1/faceledger");
    await setSetting(env, "gh_repo", repo);
    await logIt(env, who, "Changed update repository", null, repo || "(cleared)");
    const g = await ghReleases(env, true);
    return json({ ok: true, repo, count: g.list.length, error: g.error });
  }

  if (path === "/admin/api/releases" && req.method === "GET") {
    const { results } = await DB.prepare("SELECT build, name, notes, size, published, uploaded_at FROM releases ORDER BY build DESC").all();
    const origin = new URL(req.url).origin;
    for (const r of results) r.url = await signedLink(env, origin, r.build); // test link, 24 h
    return json({ releases: results });
  }

  if ((m = /^\/admin\/api\/releases\/(\d+)\/update$/.exec(path)) && req.method === "POST") {
    const rel = await DB.prepare("SELECT * FROM releases WHERE build = ?").bind(+m[1]).first();
    if (!rel) return fail(404, "not_found", "Release not found");
    await DB.prepare("UPDATE releases SET name=?, notes=?, published=? WHERE build=?").bind(
      body.name != null ? String(body.name).slice(0, 60) || rel.name : rel.name,
      body.notes != null ? String(body.notes).slice(0, 3000) : rel.notes,
      body.published != null ? (body.published ? 1 : 0) : rel.published, +m[1]).run();
    return json({ ok: true });
  }

  if ((m = /^\/admin\/api\/releases\/(\d+)\/delete$/.exec(path)) && req.method === "POST") {
    const rel = await DB.prepare("SELECT * FROM releases WHERE build = ?").bind(+m[1]).first();
    if (!rel) return fail(404, "not_found", "Release not found");
    if (env.APK) await env.APK.delete(rel.r2_key);
    await DB.prepare("DELETE FROM releases WHERE build = ?").bind(+m[1]).run();
    return json({ ok: true });
  }

  return fail(404, "not_found", "Unknown admin route");
}

// ---------- online backup (FaceLedger ক্লাউড) ----------
// The phone encrypts the backup with the owner's backup password before it is sent (AES-256-GCM chunks,
// shared/backup-crypto.js), so this server only ever holds ciphertext it cannot open. A shop is the
// device's login (Authorization: Bearer <device token>), so every device of a shop sees the same backups.
//
// Storage: the bytes in Workers KV (binding BACKUPS), the list in D1 (table backups). Each shop has
// BACKUP_KEEP slots; a new backup overwrites the oldest slot, so a backup costs ONE KV write (the free
// plan allows 1,000 a day). The KV value carries the backup's id in its metadata: a stale KV read (KV
// is eventually consistent, up to ~60 s between locations) is noticed and answered "not_ready".
//
//   GET    /api/v1/backups        -> { uid, backups: [{ id, createdAt, bytes, appVersion }] } (newest first)
//   POST   /api/v1/backups        body = the ciphertext chunks one after another (octet-stream)
//                                 x-fl-backup: base64url(JSON { id, appVersion, bytes, sha256, salt, iter, sizes, ivs })
//                                 -> { ok, id, createdAt }
//   GET    /api/v1/backups/<id>   -> the ciphertext; x-fl-backup: base64url(JSON { id, createdAt, bytes, sha256, salt, iter, sizes, ivs })
//   DELETE /api/v1/backups        -> { ok } (every backup of this shop)
const BACKUP_KEEP = 2;
const BACKUP_CHUNK_MAX = 900000;   // ≤ 899,984 bytes of ciphertext + the 16-byte AES-GCM tag
const BACKUP_CHUNKS_MAX = 12;      // 10 MB of data at most
const BACKUP_PER_DAY = 8;          // uploads per shop per 24 hours (keeps the whole account inside the free KV writes)
const BACKUP_ID_RE = /^[A-Za-z0-9]{10,40}$/;
const backupKvKey = (shopId, slot) => `bk:${shopId}:${slot}`;
const b64urlJson = (o) => btoa(String.fromCharCode(...enc.encode(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function unb64urlJson(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  s += "=".repeat((4 - (s.length % 4)) % 4);
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))));
}
const b64Len = (s) => { try { return typeof s === "string" && s.length <= 64 ? atob(s).length : -1; } catch { return -1; } };

async function backupShop(req, env) {
  const row = await deviceFromToken(req, env);
  if (!row || row.revoked) return { error: fail(401, "device_revoked", "This device was removed from the shop account.") };
  if (!env.BACKUPS) return { error: fail(503, "backup_not_ready", "Online backup is not set up on this server yet.") };
  return { shop: row };
}

async function backupRows(env, shopId) {
  const { results } = await env.DB.prepare(
    "SELECT id, slot, created_at, app_version, bytes, meta FROM backups WHERE shop_id = ? ORDER BY created_at DESC"
  ).bind(shopId).all();
  return results || [];
}

async function backupList(req, env) {
  const { shop, error } = await backupShop(req, env);
  if (error) return error;
  const rows = await backupRows(env, shop.id);
  return json({
    uid: "shop_" + shop.id,
    backups: rows.map((r) => ({ id: r.id, createdAt: r.created_at, bytes: r.bytes, appVersion: r.app_version })),
  });
}

async function backupUpload(req, env) {
  const { shop, error } = await backupShop(req, env);
  if (error) return error;
  let h;
  try { h = unb64urlJson(req.headers.get("x-fl-backup")); } catch { return fail(400, "bad_request", "Invalid backup header"); }
  const sizes = Array.isArray(h.sizes) ? h.sizes : [], ivs = Array.isArray(h.ivs) ? h.ivs : [];
  const ok = h && BACKUP_ID_RE.test(String(h.id || ""))
    && sizes.length >= 1 && sizes.length <= BACKUP_CHUNKS_MAX && ivs.length === sizes.length
    && sizes.every((n) => Number.isInteger(n) && n > 16 && n <= BACKUP_CHUNK_MAX)
    && ivs.every((v) => b64Len(v) === 12)
    && b64Len(h.salt) === 16 && Number.isInteger(h.iter) && h.iter >= 600000
    && /^[0-9a-f]{64}$/.test(String(h.sha256 || "")) && Number.isInteger(h.bytes) && h.bytes > 0
    && String(h.appVersion || "").length <= 20;
  if (!ok) return fail(400, "bad_request", "Invalid backup header");
  const total = sizes.reduce((a, b) => a + b, 0);
  const declared = +req.headers.get("content-length");
  if (declared && declared !== total) return fail(400, "bad_request", "The backup size does not match");

  const now = Date.now();
  const { n } = await env.DB.prepare("SELECT COUNT(*) n FROM backup_uploads WHERE shop_id = ? AND at > ?").bind(shop.id, now - 86400000).first();
  if (n >= BACKUP_PER_DAY) return fail(429, "too_many", "Too many online backups today. Try again tomorrow.");

  const body = new Uint8Array(await req.arrayBuffer());
  if (body.length !== total) return fail(400, "bad_request", "The backup size does not match");

  // the slot: a free one, else the oldest backup's
  const rows = await backupRows(env, shop.id);
  const used = new Set(rows.map((r) => r.slot));
  let slot = 0;
  while (slot < BACKUP_KEEP && used.has(slot)) slot++;
  if (slot >= BACKUP_KEEP) slot = rows[rows.length - 1].slot;

  // forget the old backup in that slot first: a cut-off upload then never points at the wrong bytes
  await env.DB.prepare("DELETE FROM backups WHERE shop_id = ? AND (slot = ? OR id = ?)").bind(shop.id, slot, h.id).run();
  await env.BACKUPS.put(backupKvKey(shop.id, slot), body, { metadata: { id: h.id } });
  const meta = JSON.stringify({ sha256: h.sha256, salt: h.salt, iter: h.iter, sizes, ivs });
  await env.DB.batch([
    env.DB.prepare("INSERT INTO backups (shop_id, id, slot, created_at, app_version, bytes, meta) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(shop.id, h.id, slot, now, String(h.appVersion || ""), h.bytes, meta),
    env.DB.prepare("INSERT INTO backup_uploads (shop_id, at) VALUES (?, ?)").bind(shop.id, now),
    env.DB.prepare("DELETE FROM backup_uploads WHERE at < ?").bind(now - 2 * 86400000),
  ]);
  return json({ ok: true, id: h.id, createdAt: now });
}

async function backupDownload(req, env, id) {
  const { shop, error } = await backupShop(req, env);
  if (error) return error;
  const r = await env.DB.prepare("SELECT id, slot, created_at, bytes, meta FROM backups WHERE shop_id = ? AND id = ?").bind(shop.id, id).first();
  if (!r) return fail(404, "none", "Backup not found");
  const got = await env.BACKUPS.getWithMetadata(backupKvKey(shop.id, r.slot), { type: "stream" });
  if (!got || !got.value) return fail(409, "not_ready", "The backup is still being saved. Try again in a minute.");
  if (!got.metadata || got.metadata.id !== r.id) {
    try { await got.value.cancel(); } catch { /* nothing to close */ }
    return fail(409, "not_ready", "The backup is still being saved. Try again in a minute.");
  }
  const m = JSON.parse(r.meta);
  return new Response(got.value, {
    headers: {
      "content-type": "application/octet-stream",
      "x-fl-backup": b64urlJson({ id: r.id, createdAt: r.created_at, bytes: r.bytes, sha256: m.sha256, salt: m.salt, iter: m.iter, sizes: m.sizes, ivs: m.ivs }),
      "cache-control": "no-store",
      ...CORS,
    },
  });
}

async function backupDeleteAll(req, env) {
  const { shop, error } = await backupShop(req, env);
  if (error) return error;
  const rows = await backupRows(env, shop.id);
  for (const r of rows) await env.BACKUPS.delete(backupKvKey(shop.id, r.slot));
  await env.DB.prepare("DELETE FROM backups WHERE shop_id = ?").bind(shop.id).run();
  return json({ ok: true });
}

// ---------- router ----------
// ---------- b134: usage counts and crash counts (only from phones whose owner said yes) ----------
// Two tables of totals: one row per day + build + event + detail (or crash), with n added up. Nothing here says
// who sent anything. Everything about it is separate from login, licence and backup: its tables are made here, not
// in setupDb, every database error ends in a polite answer, and it stops itself long before the free daily limit.
const USAGE_MAX_BODY = 8192, USAGE_MAX_ROWS = 60, USAGE_MAX_PARTS = 8, USAGE_MAX_N = 5000;
const USAGE_CALLS_PER_DAY = 4;          // requests per phone per day (the app sends one)
const USAGE_WRITES_PER_DAY = 30000;     // of the free plan's 100,000 row writes a day: the rest stays for logins and backups
const USAGE_KEEP = 400, CRASH_KEEP = 90; // days
const USAGE_AGE = 30;                   // days: older counts are not accepted, so a part's number needs no longer memory
const YN = ["yes", "no"];
const USAGE_EVENTS = {                  // the same list as USAGE in offline/src/main.js
  app_open: {}, sale_done: { mode: ["cash", "baki"], by: ["amount", "items"] }, baki_collected: { part: YN },
  customer_added: { has_name: YN, has_photo: YN }, product_added: { via: ["type", "scan"] }, camera_on: {},
  backup_done: { where: ["cloud", "file"] }, restore_done: { where: ["cloud", "file"] },
};
const USAGE_TABLES = [ // WITHOUT ROWID: the key is the table, so an upsert writes one row and there is no extra index
  `CREATE TABLE IF NOT EXISTS usage_days (day TEXT NOT NULL, build INTEGER NOT NULL, event TEXT NOT NULL, detail TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, build, event, detail)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS crashes (day TEXT NOT NULL, build INTEGER NOT NULL, android TEXT NOT NULL, kind TEXT NOT NULL, place TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, build, android, kind, place)) WITHOUT ROWID`,
  // k = 'r:' + a part's own random number (seen before? then it is not counted again), 'p:' + a one-way mark for
  // "this phone today" (made with the token, which this server does not have), or 't:' + day (rows written today)
  `CREATE TABLE IF NOT EXISTS usage_calls (k TEXT PRIMARY KEY, day TEXT NOT NULL, n INTEGER NOT NULL) WITHOUT ROWID`,
];
let usageTablesPromise;
function usageTables(env) {
  if (!usageTablesPromise) usageTablesPromise = env.DB.batch(USAGE_TABLES.map((q) => env.DB.prepare(q))).catch((e) => { usageTablesPromise = null; throw e; });
  return usageTablesPromise;
}
const bdDay = (t) => new Date(t + 6 * 3600000).toISOString().slice(0, 10); // the day in Bangladesh
/** "mode=cash,by=items" in the list's order with only allowed values → itself; anything else → null. */
function usageDetail(event, detail) {
  const spec = Object.prototype.hasOwnProperty.call(USAGE_EVENTS, event) ? USAGE_EVENTS[event] : null;
  if (!spec || typeof detail !== "string" || detail.length > 60) return null;
  if (!detail) return "";
  const got = {};
  for (const p of detail.split(",")) { const i = p.indexOf("="); if (i < 1) return null; got[p.slice(0, i)] = p.slice(i + 1); }
  const clean = Object.keys(spec).filter((k) => got[k] !== undefined && spec[k].includes(got[k])).map((k) => k + "=" + got[k]).join(",");
  return clean === detail ? clean : null;
}
/** Is this a crash's type and place, in one of the three shapes the app writes? (never a sentence, a name or a number) */
function crashShape(kind, place) {
  if (typeof kind !== "string" || typeof place !== "string" || kind.length > 90 || place.length > 70) return false;
  if (kind === "not_responding") return place === "";
  if (/^page:[A-Z][A-Za-z]{2,30}$/.test(kind)) return /^\d{1,7}:\d{1,7}$/.test(place);
  return /^[a-z][a-z0-9_]{0,20}(\.[A-Za-z_$][A-Za-z0-9_$]{0,60})+$/.test(kind) && (place === "" || /^[A-Z][A-Za-z0-9_]{1,60}:\d{1,6}$/.test(place));
}
/** The body as text, or null when it is over the limit (reading stops there). */
async function smallBody(req, max) {
  if (+req.headers.get("content-length") > max) return null;
  if (!req.body) return "";
  const rd = req.body.getReader(), got = [];
  let size = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    size += value.length;
    if (size > max) { await rd.cancel().catch(() => {}); return null; }
    got.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const u of got) { all.set(u, at); at += u.length; }
  return new TextDecoder().decode(all);
}

// POST /api/v1/usage { parts: [{ id, rows: [{ day, build, event, detail, n }], crashes: [{ day, build, android, kind, place, n }] }] }
async function usageIn(req, env) {
  const raw = await smallBody(req, USAGE_MAX_BODY);
  if (raw === null) return fail(413, "too_big", "Too much data.");
  try {
    const dev = await deviceFromToken(req, env);
    if (!dev || dev.revoked) return fail(401, "device_revoked", "This device was removed from the shop account.");
    let body = null;
    try { body = JSON.parse(raw); } catch {}
    const parts = body && Array.isArray(body.parts) ? body.parts : null;
    if (!parts || !parts.length || parts.length > USAGE_MAX_PARTS) return fail(400, "bad_request", "Invalid request");
    const list = (v) => (Array.isArray(v) ? v : []);
    if (parts.reduce((n, p) => n + list(p && p.rows).length + list(p && p.crashes).length, 0) > USAGE_MAX_ROWS) return fail(413, "too_big", "Too much data.");

    const now = Date.now(), today = bdDay(now), last = bdDay(now + DAY), first = bdDay(now - USAGE_AGE * DAY);
    const okRow = (r) => r && typeof r.day === "string" && /^\d{4}-\d\d-\d\d$/.test(r.day) && r.day >= first && r.day <= last
      && Number.isInteger(r.build) && r.build >= 0 && r.build < 1e6 && Number.isInteger(r.n) && r.n >= 1 && r.n <= USAGE_MAX_N;
    const clean = [], seen = new Set();
    for (const p of parts) {
      if (!p || typeof p.id !== "string" || !/^[A-Za-z0-9]{16,40}$/.test(p.id) || seen.has(p.id)) continue;
      seen.add(p.id);
      const rows = list(p.rows).filter((r) => okRow(r) && usageDetail(r.event, r.detail) !== null);
      const crashes = list(p.crashes).filter((r) => okRow(r) && typeof r.android === "string" && /^(\d{1,2}(\.\d)?)?$/.test(r.android) && crashShape(r.kind, r.place));
      if (rows.length || crashes.length) clean.push({ id: p.id, rows, crashes });
    }
    if (!clean.length) return json({ ok: true, stored: 0 });

    await usageTables(env);
    const token = /^Bearer (.+)$/.exec(req.headers.get("authorization") || "")[1];
    const pk = "p:" + (await sha256("usage|" + today + "|" + token)), tk = "t:" + new Date(now).toISOString().slice(0, 10); // (the free limit's day is UTC)
    const keys = [pk, tk, ...clean.map((p) => "r:" + p.id)];
    const { results } = await env.DB.prepare(`SELECT k, n FROM usage_calls WHERE k IN (${keys.map(() => "?").join(",")})`).bind(...keys).all();
    const have = new Map(results.map((r) => [r.k, r.n]));
    if ((have.get(pk) || 0) >= USAGE_CALLS_PER_DAY) return fail(429, "too_many", "Enough for today.");
    const fresh = clean.filter((p) => !have.has("r:" + p.id));
    if (!fresh.length) return json({ ok: true, stored: 0 }); // the same request again: already counted
    const n = fresh.reduce((a, p) => a + p.rows.length + p.crashes.length, 0), writes = n + 2 * fresh.length + 3; // (+ what the clean-up deletes later)
    if ((have.get(tk) || 0) + writes > USAGE_WRITES_PER_DAY) return json({ ok: true, stored: 0 });

    const up = "INSERT INTO usage_calls (k, day, n) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n";
    const q = [];
    // one transaction: a part's number and its counts are stored together, or not at all (no ON CONFLICT on the number)
    for (const p of fresh) q.push(env.DB.prepare("INSERT INTO usage_calls (k, day, n) VALUES (?, ?, 1)").bind("r:" + p.id, today));
    q.push(env.DB.prepare(up).bind(pk, today, 1), env.DB.prepare(up).bind(tk, today, writes));
    for (const p of fresh) {
      for (const r of p.rows) q.push(env.DB.prepare("INSERT INTO usage_days (day, build, event, detail, n) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n").bind(r.day, r.build, r.event, r.detail, r.n));
      for (const r of p.crashes) q.push(env.DB.prepare("INSERT INTO crashes (day, build, android, kind, place, n) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n").bind(r.day, r.build, r.android, r.kind, r.place, r.n));
    }
    try { await env.DB.batch(q); }
    catch (e) { if (/UNIQUE|constraint/i.test(String(e && e.message))) return json({ ok: true, stored: 0 }); throw e; } // (the same request twice at the same moment)

    // the first request of a day clears what is too old
    if (!have.has(tk)) {
      try {
        await env.DB.batch([
          env.DB.prepare("DELETE FROM usage_days WHERE day < ?").bind(bdDay(now - USAGE_KEEP * DAY)),
          env.DB.prepare("DELETE FROM crashes WHERE day < ?").bind(bdDay(now - CRASH_KEEP * DAY)),
          env.DB.prepare("DELETE FROM usage_calls WHERE k >= 'p:' AND k < 'p;' AND day < ?").bind(today),
          env.DB.prepare("DELETE FROM usage_calls WHERE k >= 'r:' AND k < 'u' AND day < ?").bind(bdDay(now - (USAGE_AGE + 2) * DAY)),
        ]);
      } catch (e) { /* tomorrow */ }
    }
    return json({ ok: true, stored: n });
  } catch (e) {
    // the database is busy or its free daily limit is reached: this data is not worth an error, it is dropped
    return json({ ok: true, stored: 0 });
  }
}

/** The admin page's Usage tab (owner only). */
async function usageReport(env) {
  await usageTables(env);
  const now = Date.now(), today = bdDay(now), d7 = bdDay(now - 6 * DAY), d30 = bdDay(now - 29 * DAY);
  const sums = "SUM(CASE WHEN day = ?1 THEN n ELSE 0 END) d1, SUM(CASE WHEN day >= ?2 THEN n ELSE 0 END) d7, SUM(n) d30";
  const [opens, events, builds, crashes] = (await env.DB.batch([
    env.DB.prepare("SELECT day, SUM(n) n FROM usage_days WHERE day >= ?1 AND day <= ?2 AND event = 'app_open' GROUP BY day").bind(d30, today),
    env.DB.prepare(`SELECT event, detail, ${sums} FROM usage_days WHERE day >= ?3 AND day <= ?1 GROUP BY event, detail`).bind(today, d7, d30),
    env.DB.prepare(`SELECT build, event, ${sums} FROM usage_days WHERE day >= ?3 AND day <= ?1 GROUP BY build, event`).bind(today, d7, d30),
    env.DB.prepare("SELECT day, build, android, kind, place, n FROM crashes ORDER BY day DESC, build DESC, n DESC LIMIT 200"),
  ])).map((r) => r.results);
  const by = new Map(opens.map((r) => [r.day, r.n]));
  const days = [];
  for (let i = 29; i >= 0; i--) { const d = bdDay(now - i * DAY); days.push({ day: d, n: by.get(d) || 0 }); }
  return { today, days, names: Object.keys(USAGE_EVENTS), events, builds, crashes };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (!env.DB)
      return new Response("Almost there: this Worker has no database yet. In Cloudflare open this Worker > Bindings > Add > D1 database, name the variable DB, then open this page again.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", ...CORS } });
    try {
      await ensureSchema(env);
      if (path === "/api/v1/activate" && req.method === "POST") return await activate(req, env);
      if (path === "/api/v1/sync" && req.method === "POST") return await sync(req, env);
      if (path === "/api/v1/logout" && req.method === "POST") return await logout(req, env);
      if (path === "/api/v1/profile" && req.method === "POST") return await profile(req, env);
      if (path === "/api/v1/catalog/lookup" && req.method === "POST") return await catalogLookup(req, env);
      if (path === "/api/v1/catalog/share" && req.method === "POST") return await catalogShare(req, env);
      if (path === "/api/v1/password" && req.method === "POST") return await changePassword(req, env);
      if (path === "/api/v1/signup" && req.method === "POST") return await signup(req, env);
      if (path === "/api/v1/phone-check" && req.method === "POST") return await phoneCheck(req, env);
      if (path === "/api/v1/update" && (req.method === "GET" || req.method === "POST")) return await updateInfo(req, env);
      if (path === "/api/v1/backups" && req.method === "GET") return await backupList(req, env);
      if (path === "/api/v1/backups" && req.method === "POST") return await backupUpload(req, env);
      if (path === "/api/v1/backups" && req.method === "DELETE") return await backupDeleteAll(req, env);
      if (path === "/api/v1/usage" && req.method === "POST") return await usageIn(req, env);
      let bk;
      if ((bk = /^\/api\/v1\/backups\/([A-Za-z0-9]{10,40})$/.exec(path)) && req.method === "GET") return await backupDownload(req, env, bk[1]);
      let dl;
      if ((dl = /^\/dl\/(\d+)\/[\w.-]+\.apk$/.exec(path)) && (req.method === "GET" || req.method === "HEAD"))
        return await download(req, env, +dl[1], url);
      if (path.startsWith("/api/v1/")) return fail(404, "not_supported", "Not available on this server");
      if (path === "/admin")
        return new Response(ADMIN_HTML, {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "x-frame-options": "DENY",
            "content-security-policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
          },
        });
      if (path.startsWith("/admin/api/")) return await admin(req, env, path);
      if (path === "/") return json({ ok: true, service: "faceledger-licence" });
      return fail(404, "not_found", "Not found");
    } catch (e) {
      console.error(e);
      return fail(500, "server_error", "Server error, try again");
    }
  },
};
