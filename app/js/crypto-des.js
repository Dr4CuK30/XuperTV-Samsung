(function () {
  'use strict';
  // Wrapper que expone encryptBody / decryptBlob usando CryptoJS (3DES-ECB sin IV).
  // El flujo es idéntico al de XUPER (Node.js): JSON → 3DES(ECB) → base64 → ASCII → hex.

  function hexToWords(hex) { return window.CryptoJS.enc.Hex.parse(hex); }
  function utf8ToWords(s) { return window.CryptoJS.enc.Utf8.parse(s); }
  function wordsToBase64(w) { return window.CryptoJS.enc.Base64.stringify(w); }
  function base64ToBinaryString(b64) {
    var bin = atob(b64);
    return bin;
  }
  function stringToHex(s) {
    var h = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i) & 0xff;
      h += (c < 16 ? '0' : '') + c.toString(16);
    }
    return h;
  }
  function hexToString(h) {
    var s = '';
    for (var i = 0; i < h.length; i += 2) s += String.fromCharCode(parseInt(h.substring(i, i + 2), 16));
    return s;
  }

  function encryptBody(jsonStr, keyHex) {
    var CJ = window.CryptoJS;
    var key = hexToWords(keyHex);
    var plain = utf8ToWords(jsonStr);
    var enc = CJ.TripleDES.encrypt(plain, key, {
      mode: CJ.mode.ECB,
      padding: CJ.pad.Pkcs7
    });
    var b64 = wordsToBase64(enc.ciphertext);
    return stringToHex(b64);
  }

  function decryptBlob(hexStr, keyHex) {
    var CJ = window.CryptoJS;
    var key = hexToWords(keyHex);
    var asciiB64 = hexToString(hexStr);
    var cipherWords = CJ.enc.Base64.parse(asciiB64);
    var dec = CJ.TripleDES.decrypt({ ciphertext: cipherWords }, key, {
      mode: CJ.mode.ECB,
      padding: CJ.pad.Pkcs7
    });
    return CJ.enc.Utf8.stringify(dec);
  }

  window.CryptoDES = { encryptBody: encryptBody, decryptBlob: decryptBlob };
})();
