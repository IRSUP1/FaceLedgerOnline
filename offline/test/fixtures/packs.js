/* Test packs for "Scan product" (drawn, in the page): an English pack, a Bangla pack and a barcode-only
 * pack, each with four sides, so the scan can be shown the front and then turned. */
(function () {
  const ean = (g, code, x, y, w, h) => {
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
    const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
    const P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
    const d = code.split('').map(Number); let bits = '101';
    for (let i = 1; i <= 6; i++) bits += (P[d[0]][i - 1] === 'L' ? L : G)[d[i]];
    bits += '01010'; for (let i = 7; i <= 12; i++) bits += R[d[i]]; bits += '101';
    const m = w / bits.length;
    g.fillStyle = '#fff'; g.fillRect(x - 11 * m, y - 4 * m, w + 22 * m, h + 18 * m); // quiet zone: 11 modules each side
    g.fillStyle = '#000';
    for (let i = 0; i < bits.length; i++) if (bits[i] === '1') g.fillRect(Math.round(x + i * m), y, Math.ceil(m), h);
    g.font = `${Math.round(m * 9)}px Arial`; g.textAlign = 'center'; g.fillText(code, x + w / 2, y + h + m * 10);
  };
  const BN = "'Noto Sans Bengali'";
  /** kind: 'en' | 'bn' | 'code';  side 0 = front, 1..3 = the other sides;  jitter moves it a little. */
  window.drawPack = (kind, side = 0, jitter = 0, code) => {
    const W = 720, H = 720, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#3a3f46'; g.fillRect(0, 0, W, H);
    g.save(); g.translate(jitter * 6, jitter * 4);
    const narrow = side === 1 || side === 3;
    const pw = W * (narrow ? 0.42 : 0.72), ph = H * 0.84, px = (W - pw) / 2, py = H * 0.08;
    const box = (fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(px, py, pw, ph, 18); g.fill(); };
    const txt = (s, y, size, color, font = 'Arial', weight = 'bold') => { g.fillStyle = color; g.font = `${weight} ${size}px ${font}`; g.textAlign = 'center'; g.fillText(s, W / 2, py + ph * y); };
    const colors = { en: ['#f4c430', '#c8102e'], bn: ['#fff3e0', '#e65100'], code: ['#e8eef3', '#7a8ea3'] }[kind];
    if (side === 0) {
      if (kind === 'en') {
        box(colors[0]); g.fillStyle = colors[1]; g.fillRect(px, py + ph * 0.06, pw, ph * 0.2);
        txt('TEER', 0.21, 86, '#fff'); txt('Soybean Oil', 0.38, 56, '#1b3a6b');
        txt('Fortified with Vitamin A', 0.46, 22, '#333', 'Arial', 'normal'); txt('1 L', 0.62, 64, '#1b3a6b');
        txt('MRP Tk 185', 0.78, 34, '#111'); txt('City Edible Oil Ltd.', 0.9, 18, '#333', 'Arial', 'normal');
      } else if (kind === 'bn') {
        box(colors[0]); g.fillStyle = colors[1]; g.fillRect(px, py + ph * 0.05, pw, ph * 0.22);
        txt('রাঁধুনী', 0.21, 80, '#fff', BN); txt('হলুদ গুঁড়া', 0.4, 60, '#4e2600', BN);
        txt('নিট ওজন ২০০ গ্রাম', 0.58, 40, '#222', BN); txt('সর্বোচ্চ খুচরা মূল্য ৳৮৫', 0.74, 34, '#111', BN);
      } else {
        box(colors[0]); ean(g, code, px + pw * 0.14, py + ph * 0.32, pw * 0.72, ph * 0.3);
      }
    } else if (side === 2) { // the back: a barcode and small print
      box(kind === 'code' ? '#d7e3ee' : colors[0]);
      g.fillStyle = 'rgba(0,0,0,.55)'; for (let i = 0; i < 7; i++) g.fillRect(px + pw * 0.12, py + ph * (0.1 + i * 0.045), pw * (0.5 + (i % 3) * 0.12), ph * 0.018);
      if (code) ean(g, code, px + pw * 0.16, py + ph * 0.52, pw * 0.68, ph * 0.24);
    } else { // a narrow side panel
      box(side === 1 ? colors[1] : colors[0]);
      g.fillStyle = side === 1 ? '#fff' : colors[1]; for (let i = 0; i < 9; i++) g.fillRect(px + pw * 0.15, py + ph * (0.15 + i * 0.07), pw * 0.7, ph * 0.03);
      g.beginPath(); g.arc(W / 2, py + ph * 0.85, pw * 0.22, 0, 7); g.fill();
    }
    g.restore();
    return c;
  };
  /** A scan "camera": the front until the scan asks to turn, then the other sides, slowly. */
  window.packCamera = (kind, code) => {
    let turnedAt = 0;
    return (ms) => {
      const turning = document.querySelector('.ps-tip.turn');
      if (turning && !turnedAt) turnedAt = ms;
      const side = turnedAt ? 1 + Math.floor((ms - turnedAt) / 900) % 3 : 0;
      return window.drawPack(kind, side, Math.sin(ms / 300), code);
    };
  };
})();
