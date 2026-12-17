'use strict';
// b117: a SYNTHETIC Bangla QR payload with the shape of a real personal "My QR" (made-up name and account, correct CRC).
const { piece: P, withCrc } = require('../../../shared/emvqr.js');
/** The shape of a real personal "My QR" (~275 characters), with made-up contents. */
function payload(o = {}) {
  const body = P('00', '01') + P('01', o.once ? '12' : '11')
    + P('26', P('00', 'bd.org.bb.npsb') + P('01', '0000000000000000999') + P('02', '01700000000'))
    + P('52', '0000') + P('53', o.cur || '050') + (o.once ? P('54', '250.00') : '') + P('58', o.cc || 'BD')
    + P('59', o.name || 'TEST SHOP OWNER') + P('60', 'DHAKA') + P('62', P('01', 'X0000000001'))
    + P('80', P('00', 'bd.org.bb.npsb') + P('01', 'A'.repeat(40) + 'b9+/' + 'Z'.repeat(20)))
    + P('81', P('00', 'bd.org.bb.npsb') + P('01', 'Q'.repeat(24)));
  return withCrc(body);
}
module.exports = { payload };
