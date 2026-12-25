/*
 * 分隔符 ↔ 换行核心逻辑（Chrome 扩展页面直接加载）。
 *
 * 约束：
 * - 纯 JS、无任何依赖、不做 I/O，方便同一份代码被浏览器页面与 Node 单测复用；
 * - 行为对齐 huatools.com/my-split/（去分隔符 / 去空行 / 去前后空格 / 换行转分隔符 /
 *   行尾加分隔符 / 行首加分隔符 / 合一行），离线也能得到一致结果；
 * - 对外只挂在 globalThis.SplitCore 上：Chrome 用 <script> 直接加载，
 *   因此不能使用 ESM export / require。
 */
(function (global) {
  "use strict";

  // 站点约定：输入框里写 "\\t" 表示 Tab；其他字符一律按字面量处理。
  function parseSeparator(raw) {
    return String(raw === undefined || raw === null ? "" : raw).replace(/\\t/g, "\t");
  }

  // 浏览器 textarea / 剪贴板可能带 CRLF 换行，
  // 先归一化，保证同一份文本在页面输入与文件读取时结果一致。
  function normalizeNewlines(text) {
    return String(text === undefined || text === null ? "" : text).replace(/\r\n?/g, "\n");
  }

  /**
   * 按分隔符拆分文本。
   * options 与 huatools 的三个勾选框一一对应：
   * - removeSeparator: 勾选时把分隔符替换为换行；不勾选则在分隔符后追加换行（保留分隔符）
   * - removeEmptyLines: 去掉空行（同时按原站点实现 trim 整体结果）
   * - trimLines: 去掉每一行前后空格
   */
  function splitBySeparator(text, separatorRaw, options) {
    var rawInput = String(text === undefined || text === null ? "" : text);
    var sep = parseSeparator(separatorRaw);
    var opts = options || {};
    var removeSeparator = opts.removeSeparator !== false; // 默认 true，与站点默认勾选一致
    var removeEmptyLines = opts.removeEmptyLines !== false; // 默认 true
    var trimLines = opts.trimLines === true; // 默认 false

    // 分隔符为空时原站点不替换：结果等于输入，并提示用户输入分隔符。
    if (!sep) {
      return { ok: false, error: "EMPTY_SEPARATOR", output: rawInput };
    }
    if (!rawInput.trim()) {
      return { ok: true, output: "" };
    }

    var input = normalizeNewlines(rawInput);
    // 用 split/join 做字面量替换：比原站点 new RegExp("\\" + sep) 更稳，
    // 多字符分隔符或正则元字符（| . * 等）都能按预期工作。
    var out = input.split(sep).join(removeSeparator ? "\n" : sep + "\n");

    if (trimLines) {
      out = out
        .split("\n")
        .map(function (line) {
          return line.trim();
        })
        .join("\n");
    }
    if (removeEmptyLines) {
      // 与站点实现保持一致：trim() 顺带去首尾空白，再把连续空行压成一行。
      out = out.trim().replace(/\n{2,}/g, "\n");
    }
    return { ok: true, output: out };
  }

  // 以下四个是原站点作用在“结果框”上的按钮，语义逐字对齐。
  function newlineToSeparator(output, separatorRaw) {
    var sep = parseSeparator(separatorRaw);
    return String(output === undefined || output === null ? "" : output)
      .trim()
      .replace(/\n/g, sep);
  }

  function addSeparatorToLineEnd(output, separatorRaw) {
    var sep = parseSeparator(separatorRaw);
    return String(output === undefined || output === null ? "" : output).replace(/\n/g, sep + "\n") + sep;
  }

  function addSeparatorToLineStart(output, separatorRaw) {
    var sep = parseSeparator(separatorRaw);
    return sep + String(output === undefined || output === null ? "" : output).replace(/\n/g, "\n" + sep);
  }

  function joinLines(output) {
    return String(output === undefined || output === null ? "" : output).replace(/\n/g, "");
  }

  function countStats(text) {
    var s = String(text === undefined || text === null ? "" : text);
    if (!s) {
      return { lines: 0, chars: 0 };
    }
    return { lines: s.split("\n").length, chars: s.length };
  }

  global.SplitCore = {
    parseSeparator: parseSeparator,
    normalizeNewlines: normalizeNewlines,
    splitBySeparator: splitBySeparator,
    newlineToSeparator: newlineToSeparator,
    addSeparatorToLineEnd: addSeparatorToLineEnd,
    addSeparatorToLineStart: addSeparatorToLineStart,
    joinLines: joinLines,
    countStats: countStats
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
