/* Ten test packs for "Scan product" (drawn in the page; real packs would be photos): each has a FRONT and
 * a BACK, drawn big like a camera still, and what the scan should end with. */
(function () {
  const BN = "'Noto Sans Bengali'";
  const ean = (g, code, x, y, w, h) => {
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
    const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
    const P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
    const d = code.split('').map(Number); let bits = '101';
    for (let i = 1; i <= 6; i++) bits += (P[d[0]][i - 1] === 'L' ? L : G)[d[i]];
    bits += '01010'; for (let i = 7; i <= 12; i++) bits += R[d[i]]; bits += '101';
    const m = w / bits.length;
    g.fillStyle = '#fff'; g.fillRect(x - 11 * m, y - 4 * m, w + 22 * m, h + 18 * m); g.fillStyle = '#000';
    for (let i = 0; i < bits.length; i++) if (bits[i] === '1') g.fillRect(Math.round(x + i * m), y, Math.ceil(m), h);
    g.font = `${Math.round(m * 9)}px Arial`; g.textAlign = 'center'; g.fillText(code, x + w / 2, y + h + m * 10);
  };
  // each pack: colours, front lines [text, size (of 1600), colour, font, band?], back lines, barcode, expected
  const PACKS = {
    teer: { bg: '#f4c430', band: '#c8102e', code: '8901234567890',
      front: [['TEER', 150, '#fff', 'Arial', 1], ['তীর', 110, '#fff', BN, 1], ['Soybean Oil', 96, '#1b3a6b'], ['সয়াবিন তেল', 84, '#1b3a6b', BN], ['Fortified with Vitamin A', 40, '#333'], ['Net Volume 1 L', 52, '#1b3a6b']],
      back: [['City Edible Oil Ltd.', 40, '#222'], ['MRP Tk 185.00', 64, '#000'], ['MFG 12/08/26  EXP 11/08/27', 40, '#222'], ['Batch No: 2314', 40, '#222']],
      want: { en: 'Teer Soybean Oil', bn: 'তীর সয়াবিন তেল', size: '1 L', mrp: 18500, category: 'Oil & ghee' } },
    salt: { bg: '#ffffff', band: '#0057b8', code: '8941100500019',
      front: [['ACI', 160, '#fff', 'Arial', 1], ['Pure Salt', 100, '#0057b8'], ['এসিআই বিশুদ্ধ লবণ', 72, '#0057b8', BN], ['Net Wt. 1 kg', 56, '#222'], ['MRP ৳42', 56, '#c00']],
      back: [['ACI Limited, Dhaka', 40, '#333'], ['Ingredients: salt, potassium iodate', 34, '#333']],
      want: { en: 'ACI Pure Salt', bn: 'এসিআই বিশুদ্ধ লবণ', size: '1 kg', mrp: 4200, category: 'Sugar & salt' } },
    atta: { bg: '#fff7e6', band: '#2e7d32', code: '8941234500015',
      front: [['Fresh', 150, '#fff', 'Arial', 1], ['Atta', 120, '#2e7d32'], ['ফ্রেশ আটা', 90, '#2e7d32', BN], ['2 kg', 70, '#222'], ['MRP Tk. 130', 56, '#000']],
      back: [['Meghna Group of Industries', 36, '#333'], ['Best before 6 months', 36, '#333']],
      want: { en: 'Fresh Atta', bn: 'ফ্রেশ আটা', size: '2 kg', mrp: 13000, category: 'Flour & atta' } },
    juice: { bg: '#ffe082', band: '#e65100', code: '8906001234562',
      front: [['PRAN', 150, '#fff', 'Arial', 1], ['Mango Juice', 96, '#e65100'], ['প্রাণ ম্যাংগো জুস', 72, '#e65100', BN], ['250 ml', 64, '#222']],
      back: [['MRP 25/-', 64, '#000'], ['PRAN Foods Ltd.', 36, '#333'], ['MFG: 01/11/26', 36, '#333']],
      want: { en: 'Pran Mango Juice', bn: 'প্রাণ ম্যাংগো জুস', size: '250 ml', mrp: 2500, category: 'Drinks' } },
    biscuit: { bg: '#e3f2fd', band: '#1565c0', code: '8941161001014',
      front: [['Olympic', 130, '#fff', 'Arial', 1], ['Energy Plus Biscuit', 76, '#1565c0'], ['এনার্জি প্লাস বিস্কুট', 66, '#1565c0', BN], ['Net Wt. 75 g', 52, '#222'], ['MRP Tk 20', 52, '#000']],
      back: [['Ingredients: wheat flour, sugar, palm oil, milk', 30, '#333']],
      want: { en: 'Olympic Energy Plus Biscuit', bn: 'এনার্জি প্লাস বিস্কুট', size: '75 g', mrp: 2000, category: 'Biscuits & snacks' } },
    soap: { bg: '#fce4ec', band: '#ad1457', code: '8901030704871',
      front: [['LUX', 170, '#fff', 'Arial', 1], ['Soft Touch Soap', 80, '#ad1457'], ['লাক্স সাবান', 80, '#ad1457', BN], ['100 g', 64, '#222']],
      back: [['M.R.P. ৳ 55', 64, '#000'], ['Unilever Bangladesh Limited', 34, '#333']],
      want: { en: 'Lux Soft Touch Soap', bn: 'লাক্স সাবান', size: '100 g', mrp: 5500, category: 'Toiletries' } },
    bangla: { bg: '#fff3e0', band: '#e65100', code: '8941100511114',
      front: [['রাঁধুনী', 140, '#fff', BN, 1], ['হলুদ গুঁড়া', 110, '#4e2600', BN], ['নিট ওজন ২০০ গ্রাম', 66, '#222', BN], ['সর্বোচ্চ খুচরা মূল্য ৳৮৫', 58, '#111', BN]],
      back: [['উৎপাদনকারী: স্কয়ার ফুড', 40, '#333', BN]],
      want: { en: '', bn: 'রাঁধুনী হলুদ গুঁড়া', size: '200 g', mrp: 8500, category: 'Spices' } },
    backmrp: { bg: '#e8f5e9', band: '#1b5e20', code: '5740700993013',
      front: [['DANISH', 140, '#fff', 'Arial', 1], ['Condensed Milk', 86, '#1b5e20'], ['ডেনিশ কনডেন্সড মিল্ক', 64, '#1b5e20', BN], ['Net Wt. 397 g', 56, '#222']],
      back: [['MRP Tk 120', 64, '#000'], ['Imported by Danish Foods Ltd.', 34, '#333']],
      want: { en: 'Danish Condensed Milk', bn: 'ডেনিশ কনডেন্সড মিল্ক', size: '397 g', mrp: 12000, category: 'Dairy' } },
    glossy: { bg: '#00acc1', band: '#004d61', code: '8901030609428', glossy: true,
      front: [['KOOL', 150, '#fff', 'Arial', 1], ['Fresh Shampoo', 86, '#fff'], ['কুল শ্যাম্পু', 80, '#fff', BN], ['180 ml', 64, '#fff'], ['MRP Tk 199', 56, '#fff']],
      back: [],
      want: { en: 'Kool Fresh Shampoo', bn: 'কুল শ্যাম্পু', size: '180 ml', mrp: 19900, category: 'Toiletries' } },
    sachet: { bg: '#fff', band: '#00838f', code: '8901030777110', small: true,
      front: [['Wheel', 120, '#fff', 'Arial', 1], ['Washing Powder', 64, '#00838f'], ['হুইল ওয়াশিং পাউডার', 54, '#00838f', BN], ['20 g', 52, '#222'], ['MRP Tk 5', 46, '#000']],
      back: [],
      want: { en: 'Wheel Washing Powder', bn: 'হুইল ওয়াশিং পাউডার', size: '20 g', mrp: 500, category: 'Cleaning' } },
  };
  /** One side of a pack, drawn like a camera picture of the scan square (size px). */
  function side(key, which, size = 1600, jitter = 0) {
    const P = PACKS[key], c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), k = size / 1600;
    g.fillStyle = '#3a3f46'; g.fillRect(0, 0, size, size);
    g.save(); g.translate(jitter * 8 * k, jitter * 5 * k);
    const sc = P.small && which === 'front' ? 0.62 : 1; // a small sachet fills less of the square
    const pw = 1260 * k * sc, ph = 1480 * k * sc, px = (size - pw) / 2, py = (size - ph) / 2;
    g.fillStyle = P.bg; g.beginPath(); g.roundRect(px, py, pw, ph, 30 * k); g.fill();
    const lines = which === 'front' ? P.front : P.back;
    let y = py + 60 * k * sc;
    for (const [text, fs, col, font = 'Arial', band] of lines) {
      const f = fs * k * sc;
      if (band) { g.fillStyle = P.band; g.fillRect(px, y - 10 * k, pw, f * 1.5); }
      g.fillStyle = col; g.font = `bold ${f}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'top';
      g.fillText(text, size / 2, y + (band ? f * 0.15 : 0), pw * 0.94);
      y += f * (band ? 1.65 : 1.45);
    }
    if (which === 'back' || (!P.back.length && which === 'front')) ean(g, P.code, size / 2 - 300 * k * sc, py + ph - 420 * k * sc, 600 * k * sc, 260 * k * sc);
    if (P.glossy && which === 'front') { // a shiny wrapper: a strong light band and a gradient
      const gr = g.createLinearGradient(px, py, px + pw, py + ph); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.45, 'rgba(255,255,255,.55)'); gr.addColorStop(0.55, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(0,0,0,.25)');
      g.fillStyle = gr; g.fillRect(px, py, pw, ph);
    }
    g.restore();
    return c;
  }
  window.PACKS10 = PACKS;
  window.packSide = side;
  /** Test hooks for one pack: the live view (small, turning when asked) and the two stills. */
  window.usePack = (key) => {
    let turnedAt = 0;
    window.__flScanFrame = (ms) => {
      const turning = document.querySelector('.ps-tip.turn');
      if (turning && !turnedAt) turnedAt = ms;
      const sideNo = turnedAt ? Math.floor((ms - turnedAt) / 700) % 3 : 0;
      const c = side(key, sideNo === 1 ? 'back' : 'front', 720, Math.sin(ms / 300));
      if (sideNo === 2) { const r = document.createElement('canvas'); r.width = r.height = 720; const g = r.getContext('2d'); g.translate(360, 360); g.rotate(0.5); g.drawImage(c, -360, -360); return r; }
      return c;
    };
    window.__flScanStill = (step) => (step === 'front' ? side(key, 'front') : PACKS[key].back.length ? side(key, 'back') : null);
  };
})();
