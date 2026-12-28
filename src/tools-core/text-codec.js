/*
 * 工具箱纯逻辑：文本编码转换（URL / Base64 / Unicode）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上，
 * 浏览器用 <script> 加载，Node 测试直接 require 后读 globalThis。
 * 拆自原 encode-time.js：原来「编码/时间」一个下拉塞了 11 个模式，
 * 现在只保留编解码相关的 6 个模式，哈希与时间戳各自独立成工具。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};

  function bytesToBinary(bytes) {
    var binary = "";
    var chunkSize = 0x8000;
    for (var i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return binary;
  }

  function utf8ToBase64(text) {
    return btoa(bytesToBinary(new TextEncoder().encode(text)));
  }

  function base64ToUtf8(base64) {
    var binary = atob(base64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8").decode(bytes);
  }

  function unicodeEscape(text) {
    var out = "";
    for (var i = 0; i < text.length; i += 1) {
      var code = text.charCodeAt(i);
      if (code > 0x7e) {
        // 按 UTF-16 码元逐个转义：BMP 外字符会自然输出成两个 \uXXXX（代理对）
        out += "\\u" + code.toString(16).padStart(4, "0").toUpperCase();
      } else {
        out += text.charAt(i);
      }
    }
    return out;
  }

  function unicodeUnescape(text) {
    return text.replace(/\\u([0-9a-fA-F]{4})/g, function (_all, hex) {
      return String.fromCharCode(parseInt(hex, 16));
    });
  }

  /**
   * 文本编码转换统一入口。
   * mode: url-encode | url-decode | base64-encode | base64-decode |
   *       unicode-escape | unicode-unescape
   */
  function textCodec(text, options) {
    var opts = options || {};
    var mode = opts.mode || "url-encode";
    var rawInput = String(text === undefined || text === null ? "" : text);

    if (mode === "url-encode") {
      try {
        var encoded = opts.urlScope === "uri" ? encodeURI(rawInput) : encodeURIComponent(rawInput);
        return { ok: true, output: encoded };
      } catch (err) {
        return { ok: false, error: "INVALID_TEXT", message: err && err.message ? err.message : String(err), output: "" };
      }
    }

    if (mode === "url-decode") {
      var toDecode = rawInput.trim();
      if (!toDecode) {
        return { ok: true, output: "" };
      }
      try {
        return { ok: true, output: decodeURIComponent(toDecode) };
      } catch {
        return { ok: false, error: "INVALID_URL_ENCODING", output: "" };
      }
    }

    if (mode === "base64-encode") {
      if (!rawInput) {
        return { ok: true, output: "" };
      }
      var b64 = utf8ToBase64(rawInput);
      if (opts.base64UrlSafe === true) {
        b64 = b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      }
      return { ok: true, output: b64 };
    }

    if (mode === "base64-decode") {
      var compact = rawInput.replace(/\s+/g, "");
      if (!compact) {
        return { ok: true, output: "" };
      }
      // 自动兼容 URL 安全 Base64（- _）以及省略的尾部 =
      var normalized = compact.replace(/-/g, "+").replace(/_/g, "/");
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
        return { ok: false, error: "INVALID_BASE64", output: "" };
      }
      while (normalized.length % 4 !== 0) {
        normalized += "=";
      }
      try {
        return { ok: true, output: base64ToUtf8(normalized) };
      } catch {
        return { ok: false, error: "INVALID_BASE64", output: "" };
      }
    }

    if (mode === "unicode-escape") {
      return { ok: true, output: unicodeEscape(rawInput) };
    }

    if (mode === "unicode-unescape") {
      return { ok: true, output: unicodeUnescape(rawInput) };
    }

    return { ok: false, error: "UNKNOWN_MODE", output: "" };
  }

  ToolsCore.textCodec = textCodec;
})(typeof globalThis !== "undefined" ? globalThis : this);
