/*
 * FaceLedger — b120: the six empty-screen drawings (line style, 150×110, each under 1 KB).
 * Colours come from CSS: --ill-line, --ill-acc, --ill-ok, --ill-paper, --ill-ground (light and dark in styles.css).
 * No people, no faces, no animals. Money is "৳" as text in the app's Bangla font — never ₹ or $.
 */
(function (root) {
  'use strict';
  var L = 'var(--ill-line)', A = 'var(--ill-acc)', P = 'var(--ill-paper)', G = 'var(--ill-ground)';
  var svg = function (body) { return '<svg class="ill" viewBox="0 0 150 110" fill="none" stroke="' + L + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>'; };
  var ground = function (x0, x1) { return '<path d="M' + x0 + ' 101H' + x1 + '" stroke="' + G + '" stroke-width="2"/>'; };
  var lines = function (d) { return '<path d="' + d + '" stroke-width="2" opacity=".45"/>'; };
  root.FL_ILLUS = {
    // a receipt with a zig-zag bottom, an amber total line and a small amber "+" coin
    sales: svg(ground(30, 120) + '<path d="M50 14h48v74l-6 6-6-6-6 6-6-6-6 6-6-6-6 6-6-6z" fill="' + P + '"/>' + lines('M60 30h28M60 41h22M60 52h26') + '<path d="M60 72h28" stroke="' + A + '" stroke-width="4"/><circle cx="104" cy="22" r="9" fill="' + P + '" stroke="' + A + '"/><path d="M104 17.5v9M99.5 22h9" stroke="' + A + '"/>'),
    // an open khata book with an amber coin showing ৳
    khata: svg(ground(28, 122) + '<path d="M75 36c-13-7-29-9-45-6v58c16-3 32-1 45 6zM75 36c13-7 29-9 45-6v58c-16-3-32-1-45 6z" fill="' + P + '"/><path d="M75 36v58"/>' + lines('M40 46h24M40 56h20M86 46h24M86 56h20') + '<circle cx="114" cy="27" r="12" fill="' + A + '"/><text x="114" y="32.5" text-anchor="middle" font-size="15" font-weight="700" fill="#1E3A5F" stroke="none" font-family="\'Noto Sans Bengali\',Inter,sans-serif">৳</text>'),
    // a shelf with two small boxes and dashed empty spots
    shelf: svg(ground(26, 124) + '<path d="M32 26h86M36 26v74M114 26v74M36 62h78M36 96h78"/><rect x="44" y="42" width="14" height="20" rx="1.5" fill="' + A + '"/><rect x="62" y="48" width="12" height="14" rx="1.5" fill="' + P + '"/><path d="M82 58h24M46 90h58" stroke-dasharray="4 5" opacity=".6"/>'),
    // a delivery truck with an amber cab
    truck: svg(ground(18, 132) + '<rect x="22" y="38" width="64" height="44" rx="2" fill="' + P + '"/>' + lines('M32 50h30M32 60h18') + '<path d="M86 52h20l12 14v16H86z" fill="' + A + '"/><path d="M92 57h11l7 9H92z" fill="' + P + '"/><circle cx="42" cy="84" r="8" fill="' + P + '"/><circle cx="102" cy="84" r="8" fill="' + P + '"/>'),
    // a page with a magnifier, an amber minus in the lens
    search: svg(ground(30, 120) + '<path d="M44 14h36l14 14v68H44z" fill="' + P + '"/><path d="M80 14v14h14"/>' + lines('M54 38h26M54 49h20M54 60h14') + '<circle cx="90" cy="72" r="14" fill="' + P + '"/><path d="M100 82l13 13" stroke-width="4"/><path d="M84 72h12" stroke="' + A + '" stroke-width="3"/>'),
    // a bell with a green ✓ badge
    bell: svg(ground(34, 116) + '<path d="M75 16v6M75 22c-15 0-24 11-24 26v18l-8 12h64l-8-12V48c0-15-9-26-24-26z" fill="' + P + '"/><path d="M68 84a7 7 0 0 0 14 0"/><circle cx="99" cy="29" r="11" fill="var(--ill-ok)" stroke="none"/><path d="M93.5 29.5l4 4 7-8" stroke="#fff" stroke-width="2.6"/>'),
  };
})(typeof window !== 'undefined' ? window : globalThis);
