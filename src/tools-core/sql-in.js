/*
 * 工具箱纯逻辑：SQL IN / 元组生成（Chrome 扩展 / 单测共用）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上，
 * 浏览器用 <script> 加载，Node 测试直接 require 后读 globalThis。
 * 加载前提：shared.js 先于本文件加载（浏览器按 app.html 的 <script> 顺序，Node 见 tests/tools_core.test.js）。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};
  var normalizeNewlines = ToolsCore.normalizeNewlines;
  var parseColumnSeparator = ToolsCore.parseColumnSeparator;

  /**
   * 把一列（或每行多列）值整理成 SQL 片段。
   * options:
   * - mode: "list" 仅列表 | "in" 带括号 | "tuple" 每行多列元组
   * - quote: "single" | "double" | "none"
   * - columnSeparator: 元组模式下每行拆列的分隔符，默认 Tab（也识别字面 "\\t"）
   * - dedupe / trimValues / skipEmptyLines / escapeQuotes / nullIfEmpty / trailingSemicolon
   */
  function sqlIn(text, options) {
    var opts = options || {};
    var mode = opts.mode || "list";
    var quote = opts.quote || "single";
    var columnSeparator = parseColumnSeparator(opts.columnSeparator);
    var trimValues = opts.trimValues !== false;
    var skipEmptyLines = opts.skipEmptyLines !== false;
    var dedupe = opts.dedupe !== false;
    var escapeQuotes = opts.escapeQuotes !== false;

    if (mode === "tuple" && !columnSeparator) {
      return { ok: false, error: "EMPTY_COLUMN_SEPARATOR", output: "" };
    }

    var rawInput = String(text === undefined || text === null ? "" : text);
    if (!rawInput.trim()) {
      return { ok: true, output: "" };
    }

    // 去掉末尾单个换行，避免最后多出一个空值行；中间空行仍按 skipEmptyLines 处理
    var lines = normalizeNewlines(rawInput).replace(/\n$/, "").split("\n");
    if (skipEmptyLines) {
      lines = lines.filter(function (line) {
        return line.trim() !== "";
      });
    }
    if (trimValues && mode !== "tuple") {
      lines = lines.map(function (line) {
        return line.trim();
      });
    }
    if (dedupe) {
      var seen = new Set();
      lines = lines.filter(function (line) {
        // 元组模式保留原始行用于拆列（尾部的空单元格不能被 trim 掉），去重 key 仍按 trim 后比较
        var key = trimValues ? line.trim() : line;
        if (seen.has(key)) {
          return false;
        }
        seen.add(key);
        return true;
      });
    }

    function wrapValue(raw) {
      var q = quote === "double" ? '"' : "'";
      // SQL 标准转义：单引号写两次 ''，双引号写两次 ""
      var body = escapeQuotes ? raw.split(q).join(q + q) : raw;
      return q + body + q;
    }

    function formatValue(raw) {
      if (raw === "") {
        if (opts.nullIfEmpty === true) {
          return "NULL";
        }
        return quote === "none" ? "" : wrapValue("");
      }
      if (quote === "none") {
        return raw;
      }
      return wrapValue(raw);
    }

    var output;
    if (mode === "tuple") {
      var rows = lines.map(function (line) {
        var cells = line.split(columnSeparator).map(function (cell) {
          return trimValues ? cell.trim() : cell;
        });
        return "(" + cells.map(formatValue).join(", ") + ")";
      });
      output = rows.join(",\n");
      if (opts.trailingSemicolon === true) {
        output += ";";
      }
    } else {
      var values = lines.map(formatValue);
      output = mode === "in" ? "(" + values.join(", ") + ")" : values.join(", ");
    }

    return { ok: true, output: output };
  }

  ToolsCore.sqlIn = sqlIn;
})(typeof globalThis !== "undefined" ? globalThis : this);
