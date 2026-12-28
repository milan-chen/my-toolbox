/*
 * 工具箱纯逻辑：文本摘要（MD5 / SHA-256 / SHA-512）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上。
 * 拆自原 encode-time.js：哈希与编解码是两件事，独立成工具。
 * 一次计算三种摘要，结果带标签逐行输出，方便核对/对比。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};

  // 为什么不用 crypto.subtle：它是异步 API，而这里保持同步以便纯函数式调用与单测，
  // 且浏览器 file:// 调试、旧环境可用性不一致；纯 JS 实现可保证 Node/浏览器行为一致。
  var MD5_SHIFTS = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];

  // MD5 常量表 K[i] = floor(abs(sin(i + 1)) * 2^32)
  var MD5_CONSTANTS = [];
  for (var md5Index = 0; md5Index < 64; md5Index += 1) {
    MD5_CONSTANTS[md5Index] = Math.floor(Math.abs(Math.sin(md5Index + 1)) * 4294967296) | 0;
  }

  // SHA-256 常量表（前 64 个质数立方根的整数部分）
  var SHA256_CONSTANTS = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  // 补位后长度：末尾要留 1 字节 0x80 + 8 字节长度，且是 64 字节的倍数
  function paddedByteLength(len) {
    return (((len + 8) >> 6) << 6) + 64;
  }

  function md5Hex(text) {
    var bytes = new TextEncoder().encode(text);
    var len = bytes.length;
    var paddedLength = paddedByteLength(len);
    var data = new Uint8Array(paddedLength);
    data.set(bytes);
    data[len] = 0x80;
    var view = new DataView(data.buffer);
    // MD5 的 64 位长度按小端写；高低 32 位分开算，避免 len*8 超出 32 位精度
    view.setUint32(paddedLength - 8, (len << 3) >>> 0, true);
    view.setUint32(paddedLength - 4, Math.floor(len / 0x20000000), true);

    var h0 = 0x67452301;
    var h1 = 0xefcdab89;
    var h2 = 0x98badcfe;
    var h3 = 0x10325476;
    var words = new Array(16);

    for (var offset = 0; offset < paddedLength; offset += 64) {
      for (var w = 0; w < 16; w += 1) {
        words[w] = view.getUint32(offset + w * 4, true);
      }
      var a = h0;
      var b = h1;
      var c = h2;
      var d = h3;
      for (var i = 0; i < 64; i += 1) {
        var f;
        var g;
        if (i < 16) {
          f = (b & c) | (~b & d);
          g = i;
        } else if (i < 32) {
          f = (d & b) | (~d & c);
          g = (5 * i + 1) % 16;
        } else if (i < 48) {
          f = b ^ c ^ d;
          g = (3 * i + 5) % 16;
        } else {
          f = c ^ (b | ~d);
          g = (7 * i) % 16;
        }
        var sum = (f + a + MD5_CONSTANTS[i] + words[g]) | 0;
        var shift = MD5_SHIFTS[i];
        a = d;
        d = c;
        c = b;
        b = (b + ((sum << shift) | (sum >>> (32 - shift)))) | 0;
      }
      h0 = (h0 + a) | 0;
      h1 = (h1 + b) | 0;
      h2 = (h2 + c) | 0;
      h3 = (h3 + d) | 0;
    }

    // MD5 输出按 4 个字的小端字节序转十六进制
    var digestWords = [h0, h1, h2, h3];
    var hex = "";
    for (var k = 0; k < digestWords.length; k += 1) {
      for (var j = 0; j < 4; j += 1) {
        hex += ((digestWords[k] >>> (j * 8)) & 0xff).toString(16).padStart(2, "0");
      }
    }
    return hex;
  }

  function rotateRight(value, bits) {
    return (value >>> bits) | (value << (32 - bits));
  }

  function sha256Hex(text) {
    var bytes = new TextEncoder().encode(text);
    var len = bytes.length;
    var paddedLength = paddedByteLength(len);
    var data = new Uint8Array(paddedLength);
    data.set(bytes);
    data[len] = 0x80;
    var view = new DataView(data.buffer);
    // SHA-256 的 64 位长度按大端写
    view.setUint32(paddedLength - 8, Math.floor(len / 0x20000000), false);
    view.setUint32(paddedLength - 4, (len << 3) >>> 0, false);

    var hash = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    var schedule = new Array(64);

    for (var offset = 0; offset < paddedLength; offset += 64) {
      for (var i = 0; i < 16; i += 1) {
        schedule[i] = view.getUint32(offset + i * 4, false);
      }
      for (var j = 16; j < 64; j += 1) {
        var w15 = schedule[j - 15];
        var w2 = schedule[j - 2];
        var s0 = rotateRight(w15, 7) ^ rotateRight(w15, 18) ^ (w15 >>> 3);
        var s1 = rotateRight(w2, 17) ^ rotateRight(w2, 19) ^ (w2 >>> 10);
        schedule[j] = (schedule[j - 16] + s0 + schedule[j - 7] + s1) | 0;
      }

      var a = hash[0];
      var b = hash[1];
      var c = hash[2];
      var d = hash[3];
      var e = hash[4];
      var f = hash[5];
      var g = hash[6];
      var h = hash[7];
      for (var t = 0; t < 64; t += 1) {
        var bigS1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + bigS1 + ch + SHA256_CONSTANTS[t] + schedule[t]) | 0;
        var bigS0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (bigS0 + maj) | 0;
        h = g;
        g = f;
        f = e;
        e = (d + temp1) | 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) | 0;
      }
      hash[0] = (hash[0] + a) | 0;
      hash[1] = (hash[1] + b) | 0;
      hash[2] = (hash[2] + c) | 0;
      hash[3] = (hash[3] + d) | 0;
      hash[4] = (hash[4] + e) | 0;
      hash[5] = (hash[5] + f) | 0;
      hash[6] = (hash[6] + g) | 0;
      hash[7] = (hash[7] + h) | 0;
    }

    return hash
      .map(function (word) {
        return (word >>> 0).toString(16).padStart(8, "0");
      })
      .join("");
  }

  // ---- SHA-512：用 BigInt 处理 64 位字 ----
  // JS 位运算是 32 位的，SHA-512 全程是 64 位运算；用 BigInt 比手写 32 位高低位拆分更不易出错。
  // 要求运行环境支持 BigInt（Chrome 67+ / Node 10.4+），Chrome 扩展与 Node 24 均满足。
  var UINT64_MASK = 0xffffffffffffffffn;

  // SHA-512 常量表（前 80 个质数立方根的整数部分，64 位）
  var SHA512_CONSTANTS = [
    0x428a2f98d728ae22n, 0x7137449123ef65cdn, 0xb5c0fbcfec4d3b2fn, 0xe9b5dba58189dbbcn,
    0x3956c25bf348b538n, 0x59f111f1b605d019n, 0x923f82a4af194f9bn, 0xab1c5ed5da6d8118n,
    0xd807aa98a3030242n, 0x12835b0145706fben, 0x243185be4ee4b28cn, 0x550c7dc3d5ffb4e2n,
    0x72be5d74f27b896fn, 0x80deb1fe3b1696b1n, 0x9bdc06a725c71235n, 0xc19bf174cf692694n,
    0xe49b69c19ef14ad2n, 0xefbe4786384f25e3n, 0x0fc19dc68b8cd5b5n, 0x240ca1cc77ac9c65n,
    0x2de92c6f592b0275n, 0x4a7484aa6ea6e483n, 0x5cb0a9dcbd41fbd4n, 0x76f988da831153b5n,
    0x983e5152ee66dfabn, 0xa831c66d2db43210n, 0xb00327c898fb213fn, 0xbf597fc7beef0ee4n,
    0xc6e00bf33da88fc2n, 0xd5a79147930aa725n, 0x06ca6351e003826fn, 0x142929670a0e6e70n,
    0x27b70a8546d22ffcn, 0x2e1b21385c26c926n, 0x4d2c6dfc5ac42aedn, 0x53380d139d95b3dfn,
    0x650a73548baf63den, 0x766a0abb3c77b2a8n, 0x81c2c92e47edaee6n, 0x92722c851482353bn,
    0xa2bfe8a14cf10364n, 0xa81a664bbc423001n, 0xc24b8b70d0f89791n, 0xc76c51a30654be30n,
    0xd192e819d6ef5218n, 0xd69906245565a910n, 0xf40e35855771202an, 0x106aa07032bbd1b8n,
    0x19a4c116b8d2d0c8n, 0x1e376c085141ab53n, 0x2748774cdf8eeb99n, 0x34b0bcb5e19b48a8n,
    0x391c0cb3c5c95a63n, 0x4ed8aa4ae3418acbn, 0x5b9cca4f7763e373n, 0x682e6ff3d6b2b8a3n,
    0x748f82ee5defb2fcn, 0x78a5636f43172f60n, 0x84c87814a1f0ab72n, 0x8cc702081a6439ecn,
    0x90befffa23631e28n, 0xa4506cebde82bde9n, 0xbef9a3f7b2c67915n, 0xc67178f2e372532bn,
    0xca273eceea26619cn, 0xd186b8c721c0c207n, 0xeada7dd6cde0eb1en, 0xf57d4f7fee6ed178n,
    0x06f067aa72176fban, 0x0a637dc5a2c898a6n, 0x113f9804bef90daen, 0x1b710b35131c471bn,
    0x28db77f523047d84n, 0x32caab7b40c72493n, 0x3c9ebe0a15c9bebcn, 0x431d67c49c100d4cn,
    0x4cc5d4becb3e42b6n, 0x597f299cfc657e2an, 0x5fcb6fab3ad6faecn, 0x6c44198c4a475817n
  ];

  function rotateRight64(value, bits) {
    return ((value >> BigInt(bits)) | (value << BigInt(64 - bits))) & UINT64_MASK;
  }

  function sha512Hex(text) {
    var bytes = new TextEncoder().encode(text);
    var len = bytes.length;
    // SHA-512 块长 128 字节：末尾留 1 字节 0x80 + 16 字节长度
    var paddedLength = (((len + 16) >> 7) << 7) + 128;
    var data = new Uint8Array(paddedLength);
    data.set(bytes);
    data[len] = 0x80;
    // 末尾 16 字节大端写 128 位位长（普通输入只用到低 8 字节）
    var bitLen = BigInt(len) * 8n;
    for (var li = 0; li < 16 && bitLen > 0n; li += 1) {
      data[paddedLength - 1 - li] = Number(bitLen & 0xffn);
      bitLen >>= 8n;
    }

    var hash = [
      0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n,
      0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n
    ];
    var schedule = new Array(80);

    for (var offset = 0; offset < paddedLength; offset += 128) {
      for (var i = 0; i < 16; i += 1) {
        var word = 0n;
        for (var b = 0; b < 8; b += 1) {
          word = (word << 8n) | BigInt(data[offset + i * 8 + b]);
        }
        schedule[i] = word;
      }
      for (var j = 16; j < 80; j += 1) {
        var w15 = schedule[j - 15];
        var w2 = schedule[j - 2];
        var s0 = rotateRight64(w15, 1) ^ rotateRight64(w15, 8) ^ (w15 >> 7n);
        var s1 = rotateRight64(w2, 19) ^ rotateRight64(w2, 61) ^ (w2 >> 6n);
        schedule[j] = (schedule[j - 16] + s0 + schedule[j - 7] + s1) & UINT64_MASK;
      }

      var a = hash[0];
      var b1 = hash[1];
      var c = hash[2];
      var d = hash[3];
      var e = hash[4];
      var f = hash[5];
      var g = hash[6];
      var h = hash[7];
      for (var t = 0; t < 80; t += 1) {
        var bigS1 = rotateRight64(e, 14) ^ rotateRight64(e, 18) ^ rotateRight64(e, 41);
        // 用 MASK ^ e 代替 ~e：BigInt 的 ~ 会得到负数，先用 UINT64_MASK 截断更直观
        var ch = (e & f) ^ ((UINT64_MASK ^ e) & g);
        var temp1 = (h + bigS1 + ch + SHA512_CONSTANTS[t] + schedule[t]) & UINT64_MASK;
        var bigS0 = rotateRight64(a, 28) ^ rotateRight64(a, 34) ^ rotateRight64(a, 39);
        var maj = (a & b1) ^ (a & c) ^ (b1 & c);
        var temp2 = (bigS0 + maj) & UINT64_MASK;
        h = g;
        g = f;
        f = e;
        e = (d + temp1) & UINT64_MASK;
        d = c;
        c = b1;
        b1 = a;
        a = (temp1 + temp2) & UINT64_MASK;
      }
      hash[0] = (hash[0] + a) & UINT64_MASK;
      hash[1] = (hash[1] + b1) & UINT64_MASK;
      hash[2] = (hash[2] + c) & UINT64_MASK;
      hash[3] = (hash[3] + d) & UINT64_MASK;
      hash[4] = (hash[4] + e) & UINT64_MASK;
      hash[5] = (hash[5] + f) & UINT64_MASK;
      hash[6] = (hash[6] + g) & UINT64_MASK;
      hash[7] = (hash[7] + h) & UINT64_MASK;
    }

    return hash
      .map(function (word) {
        return word.toString(16).padStart(16, "0");
      })
      .join("");
  }

  /**
   * 一次计算三种摘要。
   * 按原始文本（UTF-8）计算，不 trim：换行/空格都是参与哈希的内容。
   * 返回 { ok, output, hashes: { md5, sha256, sha512 } }。
   */
  function hashText(text) {
    var rawInput = String(text === undefined || text === null ? "" : text);
    var hashes = {
      md5: md5Hex(rawInput),
      sha256: sha256Hex(rawInput),
      sha512: sha512Hex(rawInput)
    };
    var output = [
      ["MD5", hashes.md5],
      ["SHA-256", hashes.sha256],
      ["SHA-512", hashes.sha512]
    ]
      .map(function (pair) {
        return pair[0].padEnd(8) + pair[1];
      })
      .join("\n");
    return { ok: true, output: output, hashes: hashes };
  }

  ToolsCore.hashText = hashText;
})(typeof globalThis !== "undefined" ? globalThis : this);
