(function () {
  'use strict';
  /* Pure-JS DES / 3DES-ECB — only the subset the Magis portal needs. */

  var IP = [
    58,50,42,34,26,18,10, 2,60,52,44,36,28,20,12, 4,
    62,54,46,38,30,22,14, 6,64,56,48,40,32,24,16, 8,
    57,49,41,33,25,17, 9, 1,59,51,43,35,27,19,11, 3,
    61,53,45,37,29,21,13, 5,63,55,47,39,31,23,15, 7
  ];
  var FP = [
    40, 8,48,16,56,24,64,32,39, 7,47,15,55,23,63,31,
    38, 6,46,14,54,22,62,30,37, 5,45,13,53,21,61,29,
    36, 4,44,12,52,20,60,28,35, 3,43,11,51,19,59,27,
    34, 2,42,10,50,18,58,26,33, 1,41, 9,49,17,57,25
  ];
  var PC1 = [
    57,49,41,33,25,17, 9, 1,58,50,42,34,26,18,
    10, 2,59,51,43,35,27,19,11, 3,60,52,44,36,
    63,55,47,39,31,23,15, 7,62,54,46,38,30,22,
    14, 6,61,53,45,37,29,21,13, 5,28,20,12, 4
  ];
  var PC2 = [
    14,17,11,24, 1, 5, 3,28,15, 6,21,10,
    23,19,12, 4,26, 8,16, 7,27,20,13, 2,
    41,52,31,37,47,55,30,40,51,45,33,48,
    44,49,39,56,34,53,46,42,50,36,29,32
  ];
  var SHIFTS = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1];
  var E = [
    32, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9,
     8, 9,10,11,12,13,12,13,14,15,16,17,
    16,17,18,19,20,21,20,21,22,23,24,25,
    24,25,26,27,28,29,28,29,30,31,32, 1
  ];
  var S = [
    [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
    [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
    [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
    [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
    [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
    [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
    [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
    [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,2,0,14,9,11,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,4,14,9,6,8,15,3,0,11,1,2,12,5,10,13,7]
  ];
  var P = [
    16, 7,20,21,29,12,28,17, 1,15,23,26, 5,18,31,10,
     2, 8,24,14,32,27, 3, 9,19,13,30, 6,22,11, 4,25
  ];

  function getBit(bytes, pos) {
    return (bytes[(pos - 1) >>> 3] >>> (7 - ((pos - 1) & 7))) & 1;
  }
  function setBit(bytes, pos, v) {
    var idx = (pos - 1) >>> 3, bit = 7 - ((pos - 1) & 7);
    if (v) bytes[idx] |= (1 << bit); else bytes[idx] &= ~(1 << bit);
  }
  function permute(src, table, outBits) {
    var out = new Uint8Array(Math.ceil(outBits / 8));
    for (var i = 0; i < table.length; i++) setBit(out, i + 1, getBit(src, table[i]));
    return out;
  }

  function desKeySchedule(key8) {
    var cd = permute(key8, PC1, 56);
    var c = 0, d = 0;
    for (var i = 0; i < 28; i++) { c |= getBit(cd, i + 1) << (27 - i); d |= getBit(cd, i + 29) << (27 - i); }
    var subkeys = [];
    for (var r = 0; r < 16; r++) {
      for (var s = 0; s < SHIFTS[r]; s++) {
        c = ((c << 1) | ((c >>> 27) & 1)) & 0x0FFFFFFF;
        d = ((d << 1) | ((d >>> 27) & 1)) & 0x0FFFFFFF;
      }
      var cd56 = new Uint8Array(7);
      for (var j = 0; j < 28; j++) { setBit(cd56, j + 1, (c >>> (27 - j)) & 1); setBit(cd56, j + 29, (d >>> (27 - j)) & 1); }
      subkeys.push(permute(cd56, PC2, 48));
    }
    return subkeys;
  }

  function desBlock(block8, subkeys) {
    var ip = permute(block8, IP, 64);
    var l = 0, r = 0;
    for (var i = 0; i < 32; i++) { l |= getBit(ip, i + 1) << (31 - i); r |= getBit(ip, i + 33) << (31 - i); }

    for (var round = 0; round < 16; round++) {
      var rBytes = new Uint8Array(4);
      rBytes[0] = (r >>> 24) & 0xFF; rBytes[1] = (r >>> 16) & 0xFF;
      rBytes[2] = (r >>> 8) & 0xFF; rBytes[3] = r & 0xFF;
      var expanded = permute(rBytes, E, 48);

      var xored = new Uint8Array(6);
      for (var i2 = 0; i2 < 6; i2++) xored[i2] = expanded[i2] ^ subkeys[round][i2];

      var sOut = 0;
      for (var s = 0; s < 8; s++) {
        var off = s * 6;
        var b6 = 0;
        for (var bi = 0; bi < 6; bi++) b6 |= getBit(xored, off + bi + 1) << (5 - bi);
        var row = ((b6 >> 5) << 1) | (b6 & 1);
        var col = (b6 >> 1) & 0x0F;
        sOut = (sOut << 4) | S[s][row * 16 + col];
      }

      var sBytes = new Uint8Array(4);
      sBytes[0] = (sOut >>> 24) & 0xFF; sBytes[1] = (sOut >>> 16) & 0xFF;
      sBytes[2] = (sOut >>> 8) & 0xFF; sBytes[3] = sOut & 0xFF;
      var pOut = permute(sBytes, P, 32);
      var f = 0;
      for (var pi = 0; pi < 32; pi++) f |= getBit(pOut, pi + 1) << (31 - pi);

      var newR = (l ^ f) >>> 0;
      l = r;
      r = newR;
    }

    var pre = new Uint8Array(8);
    pre[0] = (r >>> 24) & 0xFF; pre[1] = (r >>> 16) & 0xFF;
    pre[2] = (r >>> 8) & 0xFF; pre[3] = r & 0xFF;
    pre[4] = (l >>> 24) & 0xFF; pre[5] = (l >>> 16) & 0xFF;
    pre[6] = (l >>> 8) & 0xFF; pre[7] = l & 0xFF;
    return permute(pre, FP, 64);
  }

  function desEncrypt(block8, key8) { return desBlock(block8, desKeySchedule(key8)); }
  function desDecrypt(block8, key8) { return desBlock(block8, desKeySchedule(key8).reverse()); }

  function hexToBytes(hex) {
    var b = new Uint8Array(hex.length / 2);
    for (var i = 0; i < b.length; i++) b[i] = parseInt(hex.substr(i * 2, 2), 16);
    return b;
  }
  function bytesToHex(bytes) {
    var h = '';
    for (var i = 0; i < bytes.length; i++) h += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return h;
  }
  function strToBytes(s) {
    var encoder = new TextEncoder();
    return encoder.encode(s);
  }
  function bytesToStr(b) {
    var decoder = new TextDecoder();
    return decoder.decode(b);
  }

  function tripleDesEncryptECB(data, key24) {
    var k1 = key24.slice(0, 8), k2 = key24.slice(8, 16), k3 = key24.slice(16, 24);
    var sk1 = desKeySchedule(k1), sk2 = desKeySchedule(k2), sk3 = desKeySchedule(k3);
    var sk2r = sk2.slice().reverse();
    var padLen = 8 - (data.length % 8);
    var padded = new Uint8Array(data.length + padLen);
    padded.set(data);
    for (var p = 0; p < padLen; p++) padded[data.length + p] = padLen;

    var out = new Uint8Array(padded.length);
    for (var i = 0; i < padded.length; i += 8) {
      var block = padded.slice(i, i + 8);
      block = desBlock(block, sk1);
      block = desBlock(block, sk2r);
      block = desBlock(block, sk3);
      out.set(block, i);
    }
    return out;
  }

  function tripleDesDecryptECB(data, key24) {
    var k1 = key24.slice(0, 8), k2 = key24.slice(8, 16), k3 = key24.slice(16, 24);
    var sk1 = desKeySchedule(k1), sk2 = desKeySchedule(k2), sk3 = desKeySchedule(k3);
    var sk1r = sk1.slice().reverse(), sk3r = sk3.slice().reverse();
    var out = new Uint8Array(data.length);
    for (var i = 0; i < data.length; i += 8) {
      var block = data.slice(i, i + 8);
      block = desBlock(block, sk3r);
      block = desBlock(block, sk2);
      block = desBlock(block, sk1r);
      out.set(block, i);
    }
    var padVal = out[out.length - 1];
    if (padVal > 0 && padVal <= 8) out = out.slice(0, out.length - padVal);
    return out;
  }

  window.CryptoDES = {
    encryptBody: function (jsonString, keyHex) {
      var key = hexToBytes(keyHex);
      var data = strToBytes(jsonString);
      var encrypted = tripleDesEncryptECB(data, key);
      var b64 = btoa(String.fromCharCode.apply(null, encrypted));
      var asciiBytes = strToBytes(b64);
      return bytesToHex(asciiBytes);
    },
    decryptBlob: function (hexString, keyHex) {
      var key = hexToBytes(keyHex);
      var ascii = '';
      for (var i = 0; i < hexString.length; i += 2)
        ascii += String.fromCharCode(parseInt(hexString.substr(i, 2), 16));
      var raw = atob(ascii);
      var data = new Uint8Array(raw.length);
      for (var j = 0; j < raw.length; j++) data[j] = raw.charCodeAt(j);
      var decrypted = tripleDesDecryptECB(data, key);
      return bytesToStr(decrypted);
    },
    md5: null
  };
})();
