/*
 * 工具箱纯逻辑：文本排序 / 去重 / 清洗（Chrome 扩展 / 单测共用）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上，
 * 浏览器用 <script> 加载，Node 测试直接 require 后读 globalThis。
 * 加载前提：shared.js 先于本文件加载（浏览器按 app.html 的 <script> 顺序，Node 见 tests/tools_core.test.js）。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};
  var normalizeNewlines = ToolsCore.normalizeNewlines;

  /**
   * 多行文本整理。
   * options:
   * - sortMode: "none" | "asc" | "desc" | "lengthAsc" | "lengthDesc" | "reverse"
   * - dedupe / dedupeIgnoreCase / trimLines / removeEmptyLines
   * - addLineNumber / prefix / suffix
   */
  function sortLines(text, options) {
    var opts = options || {};
    var rawInput = String(text === undefined || text === null ? "" : text);
    if (!rawInput.trim()) {
      return { ok: true, output: "" };
    }

    var lines = normalizeNewlines(rawInput).replace(/\n$/, "").split("\n");
    if (opts.trimLines !== false) {
      lines = lines.map(function (line) {
        return line.trim();
      });
    }
    if (opts.removeEmptyLines !== false) {
      lines = lines.filter(function (line) {
        return line.trim() !== "";
      });
    }
    if (opts.dedupe === true) {
      var ignoreCase = opts.dedupeIgnoreCase === true;
      var seen = new Set();
      lines = lines.filter(function (line) {
        var key = ignoreCase ? line.toLowerCase() : line;
        if (seen.has(key)) {
          return false;
        }
        seen.add(key);
        return true;
      });
    }

    var sortMode = opts.sortMode || "none";
    // numeric: true 让 order2 排在 order10 前面，符合日志/订单号直觉
    var collator = new Intl.Collator("zh-CN", { numeric: true });
    if (sortMode === "asc") {
      lines.sort(function (a, b) {
        return collator.compare(a, b);
      });
    } else if (sortMode === "desc") {
      lines.sort(function (a, b) {
        return collator.compare(b, a);
      });
    } else if (sortMode === "lengthAsc") {
      lines.sort(function (a, b) {
        return a.length - b.length || collator.compare(a, b);
      });
    } else if (sortMode === "lengthDesc") {
      lines.sort(function (a, b) {
        return b.length - a.length || collator.compare(a, b);
      });
    } else if (sortMode === "reverse") {
      lines.reverse();
    }

    var prefix = typeof opts.prefix === "string" ? opts.prefix : "";
    var suffix = typeof opts.suffix === "string" ? opts.suffix : "";
    if (opts.addLineNumber === true || prefix !== "" || suffix !== "") {
      lines = lines.map(function (line, index) {
        var number = opts.addLineNumber === true ? index + 1 + ". " : "";
        return number + prefix + line + suffix;
      });
    }

    return { ok: true, output: lines.join("\n") };
  }

  ToolsCore.sortLines = sortLines;
})(typeof globalThis !== "undefined" ? globalThis : this);
