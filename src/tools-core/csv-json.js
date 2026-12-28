/*
 * 工具箱纯逻辑：CSV ↔ JSON 互转（Chrome 扩展 / 单测共用）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上，
 * 浏览器用 <script> 加载，Node 测试直接 require 后读 globalThis。
 * 加载前提：shared.js、json.js、template.js 先于本文件加载
 *   （复用 json.js 的 parseJsonText、shared.js 的 parseColumnSeparator、
 *     template.js 的 parseRowsForDelimiter / detectTemplateDelimiter）。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};
  var parseJsonText = ToolsCore.parseJsonText;
  var parseColumnSeparator = ToolsCore.parseColumnSeparator;
  var parseRowsForDelimiter = ToolsCore.parseRowsForDelimiter;
  var detectTemplateDelimiter = ToolsCore.detectTemplateDelimiter;

  // CSV 单元格 → JSON 值。
  // 为什么用 String(Number(v)) === v 判断：保证数值能无损往返；
  // "00123"（前导 0）、"1.50"、超出安全精度的长 ID 都会留作字符串，避免丢零/丢精度。
  function convertCellType(cell) {
    if (cell === "") {
      return cell;
    }
    if (cell === "true") {
      return true;
    }
    if (cell === "false") {
      return false;
    }
    var num = Number(cell);
    if (Number.isFinite(num) && String(num) === cell) {
      return num;
    }
    return cell;
  }

  // 表头去重：空表头补「列N」，重名加 _2/_3 后缀，避免对象属性互相覆盖。
  // 先预留全部原始表头：后缀要避开靠后的同名原列，否则 id,id,id_2 会生成两个 id_2 互相覆盖
  function normalizeHeaders(cells) {
    var reserved = new Set();
    cells.forEach(function (cell) {
      var text = cell.trim();
      if (text !== "") {
        reserved.add(text);
      }
    });
    var used = new Set();
    return cells.map(function (cell, index) {
      var base = cell.trim() === "" ? "列" + (index + 1) : cell.trim();
      var name = base;
      var suffix = 2;
      // 当前名被占用，或是与原列撞名的后缀名时继续往后找
      while (used.has(name) || (name !== base && reserved.has(name))) {
        name = base + "_" + suffix;
        suffix += 1;
      }
      used.add(name);
      return name;
    });
  }

  // 按 CSV 规则转义一个值：含分隔符/引号/换行/首尾空白时用双引号包裹，内部引号写两遍
  function csvEscape(value, delimiter) {
    if (value === null || value === undefined) {
      return "";
    }
    var text = typeof value === "object" ? JSON.stringify(value) : String(value);
    var needsQuote =
      text.indexOf('"') !== -1 ||
      text.indexOf("\n") !== -1 ||
      text.indexOf("\r") !== -1 ||
      text.indexOf(delimiter) !== -1 ||
      /^\s/.test(text) ||
      /\s$/.test(text);
    if (!needsQuote) {
      return text;
    }
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function resolveCsvDelimiter(rawInput, requested) {
    if (requested === undefined || requested === null || requested === "" || requested === "auto") {
      return detectTemplateDelimiter(rawInput);
    }
    if (requested === "whitespace") {
      return "whitespace";
    }
    return parseColumnSeparator(requested);
  }

  function resolveCsvOutputDelimiter(requested) {
    // 写 CSV 时 auto / whitespace 都退回逗号，避免生成看不出分隔符的文本
    if (requested === undefined || requested === null || requested === "" || requested === "auto" || requested === "whitespace") {
      return ",";
    }
    return parseColumnSeparator(requested);
  }

  /**
   * CSV ↔ JSON 统一入口。
   * mode: csv-to-json | json-to-csv
   * options: delimiter / hasHeader / parseTypes / showHeader
   */
  function csvJsonTool(text, options) {
    var opts = options || {};
    var mode = opts.mode || "csv-to-json";
    var rawInput = String(text === undefined || text === null ? "" : text);

    if (mode === "csv-to-json") {
      if (!rawInput.trim()) {
        return { ok: true, output: "", rows: 0 };
      }
      var delimiter = resolveCsvDelimiter(rawInput, opts.delimiter);
      var table = parseRowsForDelimiter(rawInput, delimiter).filter(function (row) {
        return row.some(function (cell) {
          return cell.trim() !== "";
        });
      });
      if (table.length === 0) {
        return { ok: true, output: "", rows: 0 };
      }
      var parseTypes = opts.parseTypes === true;
      var convert = function (cell) {
        return parseTypes ? convertCellType(cell) : cell;
      };
      var result;
      if (opts.hasHeader !== false) {
        var headers = normalizeHeaders(table[0]);
        var objects = [];
        for (var r = 1; r < table.length; r += 1) {
          var rowCells = table[r];
          if (rowCells.length > headers.length) {
            return {
              ok: false,
              error: "COLUMN_MISMATCH",
              line: r + 1,
              message: "第 " + (r + 1) + " 行有 " + rowCells.length + " 列，多于表头的 " + headers.length + " 列",
              output: ""
            };
          }
          var record = {};
          for (var c = 0; c < headers.length; c += 1) {
            record[headers[c]] = convert(c < rowCells.length ? rowCells[c] : "");
          }
          objects.push(record);
        }
        result = objects;
      } else {
        result = table.map(function (cells) {
          return cells.map(convert);
        });
      }
      return { ok: true, output: JSON.stringify(result, null, 2), rows: result.length };
    }

    if (mode === "json-to-csv") {
      if (!rawInput.trim()) {
        return { ok: true, output: "", rows: 0 };
      }
      var parsed = parseJsonText(rawInput);
      if (!parsed.ok) {
        return {
          ok: false,
          error: "INVALID_JSON",
          message: parsed.message,
          line: parsed.line,
          column: parsed.column,
          output: ""
        };
      }
      var data = parsed.value;
      if (!Array.isArray(data)) {
        return { ok: false, error: "NOT_ARRAY", output: "" };
      }
      if (data.length === 0) {
        return { ok: true, output: "", rows: 0 };
      }
      // 字段集合 = 所有对象 key 的并集，按首次出现顺序；缺字段的行补空
      var columns = [];
      // 用 Set 而不是普通对象做去重表：constructor / __proto__ 等字段名不会撞上 Object.prototype
      var seenColumns = new Set();
      for (var i = 0; i < data.length; i += 1) {
        var item = data[i];
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          return { ok: false, error: "NOT_OBJECT_ARRAY", line: i + 1, output: "" };
        }
        Object.keys(item).forEach(function (key) {
          if (!seenColumns.has(key)) {
            seenColumns.add(key);
            columns.push(key);
          }
        });
      }
      var outDelimiter = resolveCsvOutputDelimiter(opts.delimiter);
      var lines = [];
      if (opts.showHeader !== false) {
        lines.push(
          columns
            .map(function (key) {
              return csvEscape(key, outDelimiter);
            })
            .join(outDelimiter)
        );
      }
      for (var rowIndex = 0; rowIndex < data.length; rowIndex += 1) {
        var entry = data[rowIndex];
        lines.push(
          columns
            .map(function (key) {
              // 只读自有属性：行里缺 constructor / __proto__ 等字段时补空，不能取到原型上的值
              return csvEscape(
                Object.prototype.hasOwnProperty.call(entry, key) ? entry[key] : undefined,
                outDelimiter
              );
            })
            .join(outDelimiter)
        );
      }
      return { ok: true, output: lines.join("\n"), rows: data.length };
    }

    return { ok: false, error: "UNKNOWN_MODE", output: "" };
  }

  ToolsCore.csvJsonTool = csvJsonTool;
})(typeof globalThis !== "undefined" ? globalThis : this);
