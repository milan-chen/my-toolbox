/*
 * 工具箱纯逻辑：JSON 工具（Chrome 扩展 / 单测共用）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上，
 * 浏览器用 <script> 加载，Node 测试直接 require 后读 globalThis。
 * 加载前提：shared.js 先于本文件加载（浏览器按 app.html 的 <script> 顺序，Node 见 tests/tools_core.test.js）。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};
  var normalizeNewlines = ToolsCore.normalizeNewlines;

  function resolveJsonIndent(indent) {
    if (indent === "4") {
      return 4;
    }
    if (indent === "tab") {
      return "\t";
    }
    return 2;
  }

  function sortKeysDeep(value) {
    if (Array.isArray(value)) {
      return value.map(sortKeysDeep);
    }
    if (value && typeof value === "object") {
      var sorted = {};
      Object.keys(value)
        .sort()
        .forEach(function (key) {
          sorted[key] = sortKeysDeep(value[key]);
        });
      return sorted;
    }
    return value;
  }

  function locateJsonError(text, message) {
    var lineColumn = /line (\d+) column (\d+)/i.exec(message);
    if (lineColumn) {
      return { line: Number(lineColumn[1]), column: Number(lineColumn[2]) };
    }
    var position = /position (\d+)/i.exec(message);
    if (position) {
      var pos = Math.min(Number(position[1]), text.length);
      var prefix = text.slice(0, pos);
      var lines = prefix.split("\n");
      return { line: lines.length, column: lines[lines.length - 1].length + 1 };
    }
    return { line: null, column: null };
  }

  function parseJsonText(text) {
    var raw = String(text === undefined || text === null ? "" : text).replace(/^\uFEFF/, "");
    try {
      return { ok: true, value: JSON.parse(raw) };
    } catch (err) {
      var message = err && err.message ? err.message : String(err);
      var location = locateJsonError(raw, message);
      return { ok: false, message: message, line: location.line, column: location.column };
    }
  }

  function describeJsonValue(value) {
    if (Array.isArray(value)) {
      return "JSON 合法 · 数组 · " + value.length + " 项";
    }
    if (value === null) {
      return "JSON 合法 · null";
    }
    if (typeof value === "object") {
      return "JSON 合法 · 对象 · " + Object.keys(value).length + " 个键";
    }
    if (typeof value === "string") {
      return "JSON 合法 · 字符串";
    }
    if (typeof value === "number") {
      return "JSON 合法 · 数字";
    }
    if (typeof value === "boolean") {
      return "JSON 合法 · 布尔值";
    }
    return "JSON 合法";
  }

  /**
   * JSON 工具统一入口。
   * mode: format | minify | validate | jsonl-to-array | array-to-jsonl |
   *       escape | unescape | extract-key
   */
  function jsonTool(text, options) {
    var opts = options || {};
    var mode = opts.mode || "format";
    var rawInput = String(text === undefined || text === null ? "" : text);
    var indentValue = resolveJsonIndent(opts.indent);

    if (mode === "format" || mode === "minify" || mode === "validate") {
      if (!rawInput.trim()) {
        return { ok: true, output: "" };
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
      if (mode === "validate") {
        return { ok: true, output: describeJsonValue(parsed.value) };
      }
      var value = opts.sortKeys === true ? sortKeysDeep(parsed.value) : parsed.value;
      if (mode === "minify") {
        return { ok: true, output: JSON.stringify(value) };
      }
      return { ok: true, output: JSON.stringify(value, null, indentValue) };
    }

    if (mode === "jsonl-to-array") {
      if (!rawInput.trim()) {
        return { ok: true, output: "" };
      }
      var rawLines = normalizeNewlines(rawInput).replace(/\n$/, "").split("\n");
      var items = [];
      for (var i = 0; i < rawLines.length; i += 1) {
        if (rawLines[i].trim() === "") {
          continue;
        }
        try {
          items.push(JSON.parse(rawLines[i]));
        } catch (err) {
          return {
            ok: false,
            error: "INVALID_JSONL",
            line: i + 1,
            message: err && err.message ? err.message : String(err),
            output: ""
          };
        }
      }
      return { ok: true, output: JSON.stringify(items, null, indentValue) };
    }

    if (mode === "array-to-jsonl") {
      if (!rawInput.trim()) {
        return { ok: true, output: "" };
      }
      var arrayParsed = parseJsonText(rawInput);
      if (!arrayParsed.ok) {
        return {
          ok: false,
          error: "INVALID_JSON",
          message: arrayParsed.message,
          line: arrayParsed.line,
          column: arrayParsed.column,
          output: ""
        };
      }
      if (!Array.isArray(arrayParsed.value)) {
        return { ok: false, error: "NOT_ARRAY", output: "" };
      }
      var linesOut = arrayParsed.value.map(function (item) {
        return JSON.stringify(item);
      });
      return { ok: true, output: linesOut.join("\n") };
    }

    if (mode === "escape") {
      if (!rawInput) {
        return { ok: true, output: "" };
      }
      var quoted = JSON.stringify(rawInput);
      // 默认连同两侧引号一起输出，方便直接嵌进 JSON / Java 字符串；取消勾选只留转义后的内容
      return { ok: true, output: opts.wrapQuotes === false ? quoted.slice(1, -1) : quoted };
    }

    if (mode === "unescape") {
      var trimmed = rawInput.trim();
      if (!trimmed) {
        return { ok: true, output: "" };
      }
      var stringParsed = parseJsonText(trimmed);
      if (stringParsed.ok && typeof stringParsed.value === "string") {
        return { ok: true, output: stringParsed.value };
      }
      // 兼容没带两侧引号的转义片段，如 hello\nworld
      if (trimmed.charAt(0) !== '"') {
        var wrappedParsed = parseJsonText('"' + trimmed + '"');
        if (wrappedParsed.ok && typeof wrappedParsed.value === "string") {
          return { ok: true, output: wrappedParsed.value };
        }
      }
      return { ok: false, error: "INVALID_JSON_STRING", output: "" };
    }

    if (mode === "extract-key") {
      var targetKey = typeof opts.key === "string" ? opts.key.trim() : "";
      if (!targetKey) {
        return { ok: false, error: "EMPTY_KEY", output: "" };
      }
      if (!rawInput.trim()) {
        return { ok: true, output: "", count: 0 };
      }
      // 先按整体 JSON 解析；失败再按 JSONL 逐行解析（日志里的常见形态）
      var roots = [];
      var wholeParsed = parseJsonText(rawInput);
      if (wholeParsed.ok) {
        roots.push(wholeParsed.value);
      } else {
        var jsonlLines = normalizeNewlines(rawInput)
          .replace(/\n$/, "")
          .split("\n")
          .filter(function (line) {
            return line.trim() !== "";
          });
        if (jsonlLines.length === 0) {
          return { ok: true, output: "", count: 0 };
        }
        for (var j = 0; j < jsonlLines.length; j += 1) {
          var one = parseJsonText(jsonlLines[j]);
          if (!one.ok) {
            return {
              ok: false,
              error: "INVALID_JSON",
              line: j + 1,
              message: one.message,
              output: ""
            };
          }
          roots.push(one.value);
        }
      }

      var found = [];
      function visit(node) {
        if (Array.isArray(node)) {
          for (var a = 0; a < node.length; a += 1) {
            visit(node[a]);
          }
          return;
        }
        if (node && typeof node === "object") {
          Object.keys(node).forEach(function (k) {
            if (k === targetKey) {
              found.push(node[k]);
            }
            visit(node[k]);
          });
        }
      }
      roots.forEach(visit);

      var values = found.map(function (item) {
        return typeof item === "string" ? item : JSON.stringify(item);
      });
      if (opts.dedupe === true) {
        var seen = new Set();
        values = values.filter(function (item) {
          if (seen.has(item)) {
            return false;
          }
          seen.add(item);
          return true;
        });
      }
      return { ok: true, output: values.join("\n"), count: values.length };
    }

    return { ok: false, error: "UNKNOWN_MODE", output: "" };
  }

  ToolsCore.jsonTool = jsonTool;
  // 供 csv-json.js 复用同一套 JSON 解析/错误定位逻辑
  ToolsCore.parseJsonText = parseJsonText;
})(typeof globalThis !== "undefined" ? globalThis : this);
