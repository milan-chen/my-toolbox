/*
 * 工具箱纯逻辑：正则提取 / 替换（Chrome 扩展 / 单测共用）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上，
 * 浏览器用 <script> 加载，Node 测试直接 require 后读 globalThis。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};

  function sanitizeRegexFlags(raw) {
    var flags = typeof raw === "string" ? raw : "";
    var out = "";
    ["g", "i", "m", "s"].forEach(function (flag) {
      if (flags.indexOf(flag) !== -1) {
        out += flag;
      }
    });
    return out;
  }

  /**
   * options:
   * - mode: "extract"（默认）| "replace"
   * - pattern: 正则源码（不含两侧 /）
   * - flags: 只允许 g i m s
   * - group: 提取第几组，0 = 整个匹配（默认 0）
   * - replacement: 替换文本，支持 $1 $2 $& 等 JS 语法
   * - dedupe: 提取结果去重
   * - joinSeparator: 提取结果连接符，默认换行
   */
  function regexProcess(text, options) {
    var opts = options || {};
    var rawInput = String(text === undefined || text === null ? "" : text);
    if (!rawInput.trim()) {
      return { ok: true, output: "", count: 0 };
    }
    var pattern = typeof opts.pattern === "string" ? opts.pattern : "";
    if (pattern === "") {
      return { ok: false, error: "EMPTY_PATTERN", output: "" };
    }
    var flags = sanitizeRegexFlags(opts.flags);
    var regex;
    try {
      regex = new RegExp(pattern, flags);
    } catch (err) {
      return {
        ok: false,
        error: "INVALID_REGEX",
        message: err && err.message ? err.message : String(err),
        output: ""
      };
    }

    if (opts.mode === "replace") {
      var replacement = typeof opts.replacement === "string" ? opts.replacement : "";
      return { ok: true, output: rawInput.replace(regex, replacement) };
    }

    var groupNumber = Number(opts.group);
    var group = Number.isFinite(groupNumber) && groupNumber >= 0 ? Math.trunc(groupNumber) : 0;
    var values = [];
    var exec = RegExp.prototype.exec;
    if (flags.indexOf("g") !== -1) {
      var match;
      while ((match = exec.call(regex, rawInput)) !== null) {
        if (match[group] !== undefined) {
          values.push(match[group]);
        }
        // 零宽匹配（如 x*）不会自动推进 lastIndex，手动 +1 防止死循环
        if (match[0] === "") {
          regex.lastIndex += 1;
        }
        if (regex.lastIndex > rawInput.length) {
          break;
        }
      }
    } else {
      var single = exec.call(regex, rawInput);
      if (single && single[group] !== undefined) {
        values.push(single[group]);
      }
    }

    if (opts.dedupe === true) {
      var seen = new Set();
      values = values.filter(function (value) {
        if (seen.has(value)) {
          return false;
        }
        seen.add(value);
        return true;
      });
    }

    var separator =
      opts.joinSeparator === undefined || opts.joinSeparator === null ? "\n" : String(opts.joinSeparator);
    return { ok: true, output: values.join(separator), count: values.length };
  }

  ToolsCore.regexProcess = regexProcess;
})(typeof globalThis !== "undefined" ? globalThis : this);
