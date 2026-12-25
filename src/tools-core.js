/*
 * 工具箱里各小工具的纯转换逻辑（Chrome 扩展/测试共用）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上，
 * 浏览器用 <script> 加载，Node 测试直接 require 后读 globalThis。
 */
(function (global) {
  "use strict";

  function normalizeNewlines(text) {
    return String(text === undefined || text === null ? "" : text).replace(/\r\n?/g, "\n");
  }

  function parseColumnSeparator(raw) {
    var value = raw === undefined || raw === null ? "\t" : String(raw);
    return value === "\\t" ? "\t" : value;
  }

  /* ---------------- SQL IN / 元组生成 ---------------- */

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

  /* ---------------- 文本排序 / 去重 / 清洗 ---------------- */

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

  /* ---------------- 正则提取 / 替换 ---------------- */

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

  /* ---------------- 编码 / 时间 ---------------- */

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

  function resolveTimeZone(timeZone) {
    if (!timeZone || timeZone === "local") {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      } catch {
        return "UTC";
      }
    }
    return timeZone;
  }

  function zonedDateParts(ms, timeZone) {
    var formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: resolveTimeZone(timeZone),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    });
    var parts = {};
    formatter.formatToParts(new Date(ms)).forEach(function (part) {
      if (part.type !== "literal") {
        parts[part.type] = Number(part.value);
      }
    });
    // 某些 ICU 环境在 h23 下会把午夜返回 24:00，这里归一化成 00
    if (parts.hour === 24) {
      parts.hour = 0;
    }
    return parts;
  }

  function formatDateInTimeZone(ms, timeZone, showMillis) {
    var parts = zonedDateParts(ms, timeZone);
    var text =
      String(parts.year).padStart(4, "0") +
      "-" +
      String(parts.month).padStart(2, "0") +
      "-" +
      String(parts.day).padStart(2, "0") +
      " " +
      String(parts.hour).padStart(2, "0") +
      ":" +
      String(parts.minute).padStart(2, "0") +
      ":" +
      String(parts.second).padStart(2, "0");
    if (showMillis) {
      text += "." + String(new Date(ms).getUTCMilliseconds()).padStart(3, "0");
    }
    return text;
  }

  function timeZoneOffsetMs(ms, timeZone) {
    var truncated = ms - new Date(ms).getUTCMilliseconds();
    var parts = zonedDateParts(truncated, timeZone);
    var wallAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return wallAsUtc - truncated;
  }

  function zonedWallTimeToEpoch(parts, timeZone, millis) {
    var wallAsUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      millis
    );
    // 两次迭代：第一次按 UTC 猜偏移，第二次在跨夏令时边界时用新瞬间的真实偏移修正
    var offset = timeZoneOffsetMs(wallAsUtc, timeZone);
    var epoch = wallAsUtc - offset;
    var refinedOffset = timeZoneOffsetMs(epoch, timeZone);
    if (refinedOffset !== offset) {
      epoch = wallAsUtc - refinedOffset;
    }
    return epoch;
  }

  function parseTimestampValue(value, unit) {
    var trimmed = value.trim();
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
      return { ok: false };
    }
    var num = Number(trimmed);
    if (!Number.isFinite(num)) {
      return { ok: false };
    }
    var millis;
    if (unit === "seconds") {
      millis = num * 1000;
    } else if (unit === "milliseconds") {
      millis = num;
    } else {
      // 自动识别：当前秒级时间戳是 10 位，毫秒级是 13 位，1e11 为分界
      millis = Math.abs(num) >= 1e11 ? num : num * 1000;
    }
    if (!Number.isFinite(millis) || Math.abs(millis) > 8.64e15) {
      return { ok: false };
    }
    return { ok: true, millis: Math.round(millis) };
  }

  function parseDateLine(line, timeZone) {
    var value = line.trim();
    if (!value) {
      return { ok: false };
    }
    // 带 Z 或时区偏移的 ISO 时间本身是绝对时刻，直接按标准解析
    if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
      var isoMs = Date.parse(value);
      return Number.isFinite(isoMs) ? { ok: true, millis: isoMs } : { ok: false };
    }
    var match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(value);
    if (!match) {
      return { ok: false };
    }
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    var hour = match[4] === undefined ? 0 : Number(match[4]);
    var minute = match[5] === undefined ? 0 : Number(match[5]);
    var second = match[6] === undefined ? 0 : Number(match[6]);
    var millis = match[7] === undefined ? 0 : Number((match[7] + "00").slice(0, 3));
    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour < 0 ||
      hour > 23 ||
      minute < 0 ||
      minute > 59 ||
      second < 0 ||
      second > 59
    ) {
      return { ok: false };
    }
    var zone = resolveTimeZone(timeZone);
    var epoch = zonedWallTimeToEpoch({ year: year, month: month, day: day, hour: hour, minute: minute, second: second }, zone, millis);
    if (!Number.isFinite(epoch)) {
      return { ok: false };
    }
    // 回读校验：2026-02-31 或不存在的夏令时时间会被 Date 归一化，和输入对不上即判非法
    var check = zonedDateParts(epoch, zone);
    if (
      check.year !== year ||
      check.month !== month ||
      check.day !== day ||
      check.hour !== hour ||
      check.minute !== minute ||
      check.second !== second
    ) {
      return { ok: false };
    }
    return { ok: true, millis: epoch };
  }

  /**
   * 编码 / 时间工具的统一入口。
   * mode: url-encode | url-decode | base64-encode | base64-decode |
   *       unicode-escape | unicode-unescape | ts-to-date | date-to-ts
   */
  function encodeTime(text, options) {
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

    if (mode === "ts-to-date") {
      if (!rawInput.trim()) {
        return { ok: true, output: "" };
      }
      var timestampLines = normalizeNewlines(rawInput)
        .replace(/\n$/, "")
        .split("\n")
        .filter(function (line) {
          return line.trim() !== "";
        });
      if (timestampLines.length === 0) {
        return { ok: true, output: "" };
      }
      var formatted = [];
      for (var i = 0; i < timestampLines.length; i += 1) {
        var parsedTimestamp = parseTimestampValue(timestampLines[i], opts.timestampUnit || "auto");
        if (!parsedTimestamp.ok) {
          return { ok: false, error: "INVALID_TIMESTAMP", line: i + 1, value: timestampLines[i], output: "" };
        }
        formatted.push(formatDateInTimeZone(parsedTimestamp.millis, opts.timeZone, opts.showMillis === true));
      }
      return { ok: true, output: formatted.join("\n") };
    }

    if (mode === "date-to-ts") {
      if (!rawInput.trim()) {
        return { ok: true, output: "" };
      }
      var dateLines = normalizeNewlines(rawInput)
        .replace(/\n$/, "")
        .split("\n")
        .filter(function (line) {
          return line.trim() !== "";
        });
      if (dateLines.length === 0) {
        return { ok: true, output: "" };
      }
      var outputSeconds = opts.outputUnit === "seconds";
      var timestamps = [];
      for (var j = 0; j < dateLines.length; j += 1) {
        var parsedDate = parseDateLine(dateLines[j], opts.timeZone);
        if (!parsedDate.ok) {
          return { ok: false, error: "INVALID_DATE", line: j + 1, value: dateLines[j], output: "" };
        }
        timestamps.push(String(outputSeconds ? Math.floor(parsedDate.millis / 1000) : parsedDate.millis));
      }
      return { ok: true, output: timestamps.join("\n") };
    }

    return { ok: false, error: "UNKNOWN_MODE", output: "" };
  }

  /* ---------------- JSON 工具 ---------------- */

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

  /* ---------------- 批量模板生成 ---------------- */

  // 解析 Tab/逗号等分隔的数据，支持双引号包裹与 "" 转义（Excel/CSV 粘贴常见格式）
  function parseDelimitedRows(text, delimiter) {
    var source = normalizeNewlines(text);
    if (source === "") {
      return [];
    }
    if (source.charAt(source.length - 1) === "\n") {
      source = source.slice(0, -1);
    }
    var rows = [];
    var row = [];
    var cell = "";
    var inQuotes = false;
    var i = 0;
    while (i < source.length) {
      var ch = source.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (source.charAt(i + 1) === '"') {
            cell += '"';
            i += 2;
            continue;
          }
          inQuotes = false;
          i += 1;
          continue;
        }
        cell += ch;
        i += 1;
        continue;
      }
      if (ch === '"' && cell === "") {
        inQuotes = true;
        i += 1;
        continue;
      }
      if (ch === delimiter) {
        row.push(cell);
        cell = "";
        i += 1;
        continue;
      }
      if (ch === "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
    }
    row.push(cell);
    rows.push(row);
    return rows;
  }

  // 统一按指定分隔符拆行：whitespace 表示连续空白（空格/制表符），其余用 CSV 解析
  function parseRowsForDelimiter(text, delimiter) {
    if (delimiter === "whitespace") {
      var norm = normalizeNewlines(text);
      if (norm === "") {
        return [];
      }
      if (norm.charAt(norm.length - 1) === "\n") {
        norm = norm.slice(0, -1);
      }
      return norm.split("\n").map(function (line) {
        var trimmed = line.trim();
        return trimmed === "" ? [""] : trimmed.split(/\s+/);
      });
    }
    return parseDelimitedRows(text, delimiter);
  }

  // 自动识别表格分隔符：优先 Tab，其次逗号/竖线/分号，最后连续空白；识别不到时退回 Tab
  function detectTemplateDelimiter(text) {
    var candidates = ["\t", ",", "|", ";", "whitespace"];
    var best = null;
    for (var i = 0; i < candidates.length; i += 1) {
      var candidate = candidates[i];
      var rows = parseRowsForDelimiter(text, candidate);
      var counts = {};
      for (var r = 0; r < rows.length; r += 1) {
        if (rows[r].join("").trim() === "") {
          continue;
        }
        var len = rows[r].length;
        counts[len] = (counts[len] || 0) + 1;
      }
      var modeCols = 0;
      var modeFreq = 0;
      Object.keys(counts).forEach(function (key) {
        var cols = Number(key);
        var freq = counts[key];
        if (freq > modeFreq || (freq === modeFreq && cols > modeCols)) {
          modeCols = cols;
          modeFreq = freq;
        }
      });
      if (modeCols > 1) {
        var score = modeFreq * 100 + modeCols;
        if (!best || score > best.score) {
          best = { delimiter: candidate, score: score };
        }
      }
    }
    return best ? best.delimiter : "\t";
  }

  function describeDelimiter(delimiter) {
    if (delimiter === "\t") {
      return "Tab";
    }
    if (delimiter === "whitespace") {
      return "连续空白";
    }
    return delimiter;
  }

  /**
   * 多行多列数据 + 模板 → 每行数据生成一段文本。
   * 占位符：{0} {1}（从 0 开始的列号）、${列名}（需要启用表头）。
   * options: delimiter / hasHeader / trimCells / skipEmptyRows / emptyAsNull /
   *          blankLineBetween / template
   */
  function renderTemplate(text, options) {
    var opts = options || {};
    var rawInput = String(text === undefined || text === null ? "" : text);
    if (!rawInput.trim()) {
      return { ok: true, output: "", rows: 0 };
    }
    var requestedDelimiter = opts.delimiter === undefined ? "auto" : opts.delimiter;
    var delimiter;
    if (requestedDelimiter === "auto") {
      delimiter = detectTemplateDelimiter(rawInput);
    } else if (requestedDelimiter === "whitespace") {
      delimiter = "whitespace";
    } else {
      delimiter = parseColumnSeparator(requestedDelimiter);
    }
    if (!delimiter) {
      return { ok: false, error: "EMPTY_DELIMITER", output: "" };
    }
    var rawTemplate = typeof opts.template === "string" ? opts.template : "";
    if (rawTemplate.trim() === "") {
      return { ok: false, error: "EMPTY_TEMPLATE", output: "" };
    }
    // 模板末尾的换行去掉，避免每行渲染结果之间多出空行
    var template = rawTemplate.replace(/\n+$/, "");
    var trimCells = opts.trimCells !== false;
    var skipEmptyRows = opts.skipEmptyRows !== false;
    var hasHeader = opts.hasHeader !== false;
    var emptyAsNull = opts.emptyAsNull === true;
    var blankLineBetween = opts.blankLineBetween === true;

    var rows = parseRowsForDelimiter(rawInput, delimiter);
    if (trimCells) {
      rows = rows.map(function (row) {
        return row.map(function (cell) {
          return cell.trim();
        });
      });
    }

    var header = [];
    var dataRows = rows;
    if (hasHeader && rows.length > 0) {
      header = rows[0];
      dataRows = rows.slice(1);
    }
    if (skipEmptyRows) {
      dataRows = dataRows.filter(function (row) {
        return row.some(function (cell) {
          return cell.trim() !== "";
        });
      });
    }

    var headerIndex = {};
    if (hasHeader) {
      for (var h = 0; h < header.length; h += 1) {
        var headerName = header[h].trim();
        if (headerName !== "" && headerIndex[headerName] === undefined) {
          headerIndex[headerName] = h;
        }
      }
    }

    var placeholderPattern = /\{(\d+)\}|\$\{([^}]+)\}/g;
    var renderedRows = [];
    for (var r = 0; r < dataRows.length; r += 1) {
      var row = dataRows[r];
      var errorMessage = "";
      var rendered = template.replace(placeholderPattern, function (_all, indexText, nameText) {
        if (errorMessage) {
          return "";
        }
        var cell;
        if (indexText !== undefined) {
          var index = Number(indexText);
          if (index < 0 || index >= row.length) {
            errorMessage =
              "第 " + (r + 1) + " 条数据按「" + describeDelimiter(delimiter) + "」只分出 " + row.length +
              " 列，模板引用了第 " + (index + 1) + " 列 {" + index +
              "}；请检查“数据分隔”是否选对或该行数据是否完整";
            return "";
          }
          cell = row[index];
        } else {
          var name = String(nameText).trim();
          if (!hasHeader) {
            errorMessage = "第 " + (r + 1) + " 条数据：模板用了 ${" + name + "}，但没有启用表头（首行是表头）";
            return "";
          }
          if (headerIndex[name] === undefined) {
            errorMessage = "第 " + (r + 1) + " 条数据：表头里没有列 \"" + name + "\"";
            return "";
          }
          cell = row[headerIndex[name]];
          // 行比表头短时按空单元格处理（Excel 复制时常省略末尾空格）
          if (cell === undefined) {
            cell = "";
          }
        }
        if (cell === "" && emptyAsNull) {
          return "NULL";
        }
        return cell;
      });
      if (errorMessage) {
        return { ok: false, error: "TEMPLATE_ERROR", message: errorMessage, output: "" };
      }
      renderedRows.push(rendered);
    }

    return {
      ok: true,
      output: renderedRows.join(blankLineBetween ? "\n\n" : "\n"),
      rows: renderedRows.length
    };
  }

  function quoteSqlString(value) {
    // 标准 SQL 字符串字面量转义：单引号写两次
    return "'" + String(value).split("'").join("''") + "'";
  }

  /**
   * 多行多列数据 → 单条多行 INSERT ... VALUES (...) , (...) ;
   * options: delimiter / hasHeader / trimCells / skipEmptyRows / emptyAsNull /
   *          table / columns（逗号分隔，留空用表头）/ insertQuote（auto | all）
   */
  function renderInsert(text, options) {
    var opts = options || {};
    var rawInput = String(text === undefined || text === null ? "" : text);
    if (!rawInput.trim()) {
      return { ok: true, output: "", rows: 0 };
    }
    var table = typeof opts.table === "string" ? opts.table.trim() : "";
    if (!table) {
      return { ok: false, error: "EMPTY_TABLE", output: "" };
    }
    var requestedDelimiter = opts.delimiter === undefined ? "auto" : opts.delimiter;
    var delimiter;
    if (requestedDelimiter === "auto") {
      delimiter = detectTemplateDelimiter(rawInput);
    } else if (requestedDelimiter === "whitespace") {
      delimiter = "whitespace";
    } else {
      delimiter = parseColumnSeparator(requestedDelimiter);
    }
    if (!delimiter) {
      return { ok: false, error: "EMPTY_DELIMITER", output: "" };
    }

    var trimCells = opts.trimCells !== false;
    var skipEmptyRows = opts.skipEmptyRows !== false;
    var hasHeader = opts.hasHeader !== false;
    var emptyAsNull = opts.emptyAsNull === true;
    var quoteMode = opts.insertQuote === "all" ? "all" : "auto";

    var rows = parseRowsForDelimiter(rawInput, delimiter);
    if (trimCells) {
      rows = rows.map(function (row) {
        return row.map(function (cell) {
          return cell.trim();
        });
      });
    }
    var header = [];
    var dataRows = rows;
    if (hasHeader && rows.length > 0) {
      header = rows[0];
      dataRows = rows.slice(1);
    }
    if (skipEmptyRows) {
      dataRows = dataRows.filter(function (row) {
        return row.some(function (cell) {
          return cell.trim() !== "";
        });
      });
    }

    var columnsText = typeof opts.columns === "string" ? opts.columns.trim() : "";
    var columns;
    if (columnsText) {
      columns = columnsText
        .split(",")
        .map(function (name) {
          return name.trim();
        })
        .filter(function (name) {
          return name !== "";
        });
      if (columns.length === 0) {
        return { ok: false, error: "EMPTY_COLUMNS", output: "" };
      }
    } else if (hasHeader && header.length > 0) {
      columns = header.map(function (name) {
        return name.trim();
      });
      if (
        columns.some(function (name) {
          return name === "";
        })
      ) {
        return {
          ok: false,
          error: "EMPTY_COLUMN_NAME",
          message: "表头里有空列名，请在“列名”里手动填写列名",
          output: ""
        };
      }
    } else {
      return {
        ok: false,
        error: "EMPTY_COLUMNS",
        message: "没有列名：请填写“列名”，或勾选“首行是表头”",
        output: ""
      };
    }

    if (dataRows.length === 0) {
      return { ok: true, output: "", rows: 0 };
    }

    var expectedCols = columns.length;
    var tuples = [];
    for (var r = 0; r < dataRows.length; r += 1) {
      var row = dataRows[r];
      if (row.length < expectedCols) {
        return {
          ok: false,
          error: "COLUMN_MISMATCH",
          message:
            "第 " + (r + 1) + " 条数据按「" + describeDelimiter(delimiter) + "」只分出 " + row.length +
            " 列，需要 " + expectedCols + " 列；请检查“数据分隔”或该行数据是否完整",
          output: ""
        };
      }
      if (row.length > expectedCols) {
        return {
          ok: false,
          error: "COLUMN_MISMATCH",
          message:
            "第 " + (r + 1) + " 条数据按「" + describeDelimiter(delimiter) + "」分出 " + row.length +
            " 列，多于列名数量 " + expectedCols + "；请检查“列名”或“数据分隔”",
          output: ""
        };
      }
      var values = row.map(function (cell) {
        if (cell === "") {
          return emptyAsNull ? "NULL" : "''";
        }
        if (quoteMode === "all") {
          return quoteSqlString(cell);
        }
        // 自动模式：纯数字直接写，其余当字符串加单引号；带前导 0 的值按字符串保留（避免丢 0）
        if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(cell)) {
          return cell;
        }
        return quoteSqlString(cell);
      });
      tuples.push("(" + values.join(", ") + ")");
    }

    var output =
      "INSERT INTO " + table + " (" + columns.join(", ") + ") VALUES\n" + tuples.join(",\n") + ";";
    return { ok: true, output: output, rows: tuples.length };
  }

  // 在模板里找 VALUES 关键字：跳过单引号字符串，避免 JSON/说明文本里的 values 被误识别
  function findInsertValuesKeyword(template) {
    var inQuote = false;
    var lower = template.toLowerCase();
    for (var i = 0; i < template.length; i += 1) {
      var ch = template.charAt(i);
      if (inQuote) {
        if (ch === "'") {
          if (template.charAt(i + 1) === "'") {
            i += 1;
            continue;
          }
          inQuote = false;
        }
        continue;
      }
      if (ch === "'") {
        inQuote = true;
        continue;
      }
      if (lower.substr(i, 6) === "values") {
        var before = i === 0 ? "" : template.charAt(i - 1);
        var after = template.charAt(i + 6);
        if (!/[A-Za-z0-9_$]/.test(before) && !/[A-Za-z0-9_$]/.test(after)) {
          return i;
        }
      }
    }
    return -1;
  }

  // 把完整 INSERT 模板拆成「前缀（INSERT ... VALUES）」和「一行元组样板」。
  // 约束：VALUES 后只允许有一行 (...) 元组（末尾的逗号/分号会先去掉），
  // 这样多行数据只需要替换元组里的占位符，INSERT 头不会每行重复一遍。
  function splitInsertTemplate(rawTemplate) {
    var template = String(rawTemplate === undefined || rawTemplate === null ? "" : rawTemplate);
    template = template.replace(/^\s+|\s+$/g, "").replace(/[\s;,]+$/, "");
    var valuesAt = findInsertValuesKeyword(template);
    if (valuesAt === -1) {
      return {
        ok: false,
        error: "NO_VALUES",
        message: "模板里没有找到 VALUES：请粘贴完整的 INSERT INTO ... VALUES (...) 语句"
      };
    }
    var i = valuesAt + 6;
    while (i < template.length && /\s/.test(template.charAt(i))) {
      i += 1;
    }
    if (template.charAt(i) !== "(") {
      return {
        ok: false,
        error: "NO_TUPLE",
        message: "VALUES 后面没有找到 (...) 值；请保留一行完整的 (...)"
      };
    }
    var tupleStart = i;
    var depth = 0;
    var inQuote = false;
    var tupleEnd = -1;
    for (; i < template.length; i += 1) {
      var ch = template.charAt(i);
      if (inQuote) {
        if (ch === "'") {
          if (template.charAt(i + 1) === "'") {
            i += 1;
            continue;
          }
          inQuote = false;
        }
        continue;
      }
      if (ch === "'") {
        inQuote = true;
        continue;
      }
      if (ch === "(") {
        depth += 1;
      } else if (ch === ")") {
        depth -= 1;
        if (depth === 0) {
          tupleEnd = i + 1;
          break;
        }
      }
    }
    if (tupleEnd === -1) {
      return {
        ok: false,
        error: "UNCLOSED_TUPLE",
        message: "VALUES 后面的括号没有闭合，请检查模板"
      };
    }
    var rest = template.slice(tupleEnd).replace(/^\s+/, "");
    if (rest !== "") {
      return {
        ok: false,
        error: "MULTIPLE_TUPLES",
        message: "模板里只能保留一行 VALUES (...) 元组，请删掉多余的行"
      };
    }
    return {
      ok: true,
      prefix: template.slice(0, tupleStart),
      pattern: template.slice(tupleStart, tupleEnd)
    };
  }

  /**
   * 固定 INSERT 模板 → 只替换变量占位符，生成单条多行 INSERT。
   * 适合 INSERT 里混有大量固定值（JSON、时间、常量），每次只换几个变量的批量造数；
   * 数据输入只需要提供变量列。
   * 占位符：{列名} 或 ${列名}（按表头）、{0} {1}（按列号，从 0 开始）。
   * 占位符写在单引号内（'{name}'）时原样替换并转义单引号；否则按 insertQuote 自动加引号。
   * options: delimiter / hasHeader / trimCells / skipEmptyRows / emptyAsNull /
   *          template / insertQuote（auto | all）
   */
  function renderInsertTemplate(text, options) {
    var opts = options || {};
    var rawInput = String(text === undefined || text === null ? "" : text);
    if (!rawInput.trim()) {
      return { ok: true, output: "", rows: 0 };
    }
    var rawTemplate = typeof opts.template === "string" ? opts.template : "";
    if (rawTemplate.trim() === "") {
      return { ok: false, error: "EMPTY_TEMPLATE", output: "" };
    }
    var parts = splitInsertTemplate(rawTemplate);
    if (!parts.ok) {
      return { ok: false, error: parts.error, message: parts.message, output: "" };
    }

    var requestedDelimiter = opts.delimiter === undefined ? "auto" : opts.delimiter;
    var delimiter;
    if (requestedDelimiter === "auto") {
      delimiter = detectTemplateDelimiter(rawInput);
    } else if (requestedDelimiter === "whitespace") {
      delimiter = "whitespace";
    } else {
      delimiter = parseColumnSeparator(requestedDelimiter);
    }
    if (!delimiter) {
      return { ok: false, error: "EMPTY_DELIMITER", output: "" };
    }

    var trimCells = opts.trimCells !== false;
    var skipEmptyRows = opts.skipEmptyRows !== false;
    var hasHeader = opts.hasHeader !== false;
    var emptyAsNull = opts.emptyAsNull === true;
    var quoteMode = opts.insertQuote === "all" ? "all" : "auto";

    var rows = parseRowsForDelimiter(rawInput, delimiter);
    if (trimCells) {
      rows = rows.map(function (row) {
        return row.map(function (cell) {
          return cell.trim();
        });
      });
    }
    var header = [];
    var dataRows = rows;
    if (hasHeader && rows.length > 0) {
      header = rows[0];
      dataRows = rows.slice(1);
    }
    if (skipEmptyRows) {
      dataRows = dataRows.filter(function (row) {
        return row.some(function (cell) {
          return cell.trim() !== "";
        });
      });
    }
    if (dataRows.length === 0) {
      return { ok: true, output: "", rows: 0 };
    }

    var headerIndex = {};
    if (hasHeader) {
      for (var h = 0; h < header.length; h += 1) {
        var headerName = header[h].trim();
        if (headerName !== "" && headerIndex[headerName] === undefined) {
          headerIndex[headerName] = h;
        }
      }
    }

    var placeholderPattern = /\$\{([^}]+)\}|\{(\d+)\}|\{([A-Za-z_一-龥][A-Za-z0-9_一-龥]*)\}/g;
    var renderedRows = [];
    for (var r = 0; r < dataRows.length; r += 1) {
      var row = dataRows[r];
      var errorMessage = "";
      var rendered = parts.pattern.replace(
        placeholderPattern,
        function (all, dollarName, indexText, bareName, offset, whole) {
          if (errorMessage) {
            return "";
          }
          var cell;
          if (indexText !== undefined) {
            var index = Number(indexText);
            if (index < 0 || index >= row.length) {
              errorMessage =
                "第 " + (r + 1) + " 条数据按「" + describeDelimiter(delimiter) + "」只分出 " + row.length +
                " 列，模板引用了第 " + (index + 1) + " 列 {" + index +
                "}；请检查“数据分隔”是否选对或该行数据是否完整";
              return "";
            }
            cell = row[index];
          } else {
            var name = String(dollarName !== undefined ? dollarName : bareName).trim();
            var shown = dollarName !== undefined ? "${" + name + "}" : "{" + name + "}";
            if (!hasHeader) {
              errorMessage =
                "第 " + (r + 1) + " 条数据：模板用了 " + shown +
                "，但没有启用表头（首行是表头）；可以改用 {0} {1} 按列号";
              return "";
            }
            if (headerIndex[name] === undefined) {
              errorMessage = "第 " + (r + 1) + " 条数据：表头里没有列 \"" + name + "\"（模板占位符 " + shown + "）";
              return "";
            }
            cell = row[headerIndex[name]];
            // 行比表头短时按空单元格处理（Excel 复制时常省略末尾空格）
            if (cell === undefined) {
              cell = "";
            }
          }
          // 占位符紧贴在单引号里面（如 '{name}'）时按字符串原样替换并转义，
          // 不再重复套一层引号；否则按 insertQuote 规则生成 SQL 字面量。
          var insideQuotes =
            whole.charAt(offset - 1) === "'" && whole.charAt(offset + all.length) === "'";
          if (cell === "") {
            if (insideQuotes) {
              return "";
            }
            return emptyAsNull ? "NULL" : "''";
          }
          if (insideQuotes) {
            return String(cell).split("'").join("''");
          }
          if (quoteMode === "all") {
            return quoteSqlString(cell);
          }
          // 自动模式：纯数字直接写，其余加单引号；带前导 0 的值按字符串保留
          if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(cell)) {
            return cell;
          }
          return quoteSqlString(cell);
        }
      );
      if (errorMessage) {
        return { ok: false, error: "TEMPLATE_ERROR", message: errorMessage, output: "" };
      }
      renderedRows.push(rendered);
    }

    return {
      ok: true,
      output: parts.prefix + renderedRows.join(",\n") + ";",
      rows: renderedRows.length
    };
  }

  /* ---------------- 文本对比（行级 diff） ---------------- */

  /**
   * 行级 diff：先剥离公共前后缀，剩余部分用 LCS 动态规划回溯；
   * 中间部分超过 4,000,000 格时退化为“整体删除 + 整体新增”，避免大文本占用过多内存。
   * options: ignoreWhitespace / ignoreCase / ignoreEmptyLines / onlyDiff
   */
  function diffText(textA, textB, options) {
    var opts = options || {};
    var ignoreWhitespace = opts.ignoreWhitespace === true;
    var ignoreCase = opts.ignoreCase === true;
    var ignoreEmptyLines = opts.ignoreEmptyLines === true;
    var onlyDiff = opts.onlyDiff === true;

    function toLines(text) {
      var norm = normalizeNewlines(text);
      if (norm === "") {
        return [];
      }
      if (norm.charAt(norm.length - 1) === "\n") {
        norm = norm.slice(0, -1);
      }
      var lines = norm.split("\n");
      if (ignoreEmptyLines) {
        lines = lines.filter(function (line) {
          return line.trim() !== "";
        });
      }
      return lines;
    }

    function keyOf(line) {
      var key = line;
      if (ignoreWhitespace) {
        key = key.trim();
      }
      if (ignoreCase) {
        key = key.toLowerCase();
      }
      return key;
    }

    var linesA = toLines(textA);
    var linesB = toLines(textB);
    if (linesA.length === 0 && linesB.length === 0) {
      return {
        ok: true,
        output: "",
        diff: { empty: true, identical: true, onlyDiff: onlyDiff, ops: [], stats: { added: 0, removed: 0, unchanged: 0 } }
      };
    }

    var keysA = linesA.map(keyOf);
    var keysB = linesB.map(keyOf);

    var prefix = 0;
    while (prefix < linesA.length && prefix < linesB.length && keysA[prefix] === keysB[prefix]) {
      prefix += 1;
    }
    var suffix = 0;
    while (
      suffix < linesA.length - prefix &&
      suffix < linesB.length - prefix &&
      keysA[keysA.length - 1 - suffix] === keysB[keysB.length - 1 - suffix]
    ) {
      suffix += 1;
    }

    var midA = linesA.slice(prefix, linesA.length - suffix);
    var midB = linesB.slice(prefix, linesB.length - suffix);
    var ops = [];
    for (var p = 0; p < prefix; p += 1) {
      ops.push({ type: "equal", line: linesA[p] });
    }

    var n = midA.length;
    var m = midB.length;
    if (n === 0) {
      for (var b = 0; b < m; b += 1) {
        ops.push({ type: "insert", line: midB[b] });
      }
    } else if (m === 0) {
      for (var a = 0; a < n; a += 1) {
        ops.push({ type: "delete", line: midA[a] });
      }
    } else if (n * m <= 4000000) {
      var width = m + 1;
      var dp = new Uint32Array((n + 1) * width);
      for (var i = n - 1; i >= 0; i -= 1) {
        var rowBase = i * width;
        var nextBase = (i + 1) * width;
        for (var j = m - 1; j >= 0; j -= 1) {
          if (keysA[prefix + i] === keysB[prefix + j]) {
            dp[rowBase + j] = dp[nextBase + j + 1] + 1;
          } else {
            var down = dp[nextBase + j];
            var right = dp[rowBase + j + 1];
            dp[rowBase + j] = down >= right ? down : right;
          }
        }
      }
      var i2 = 0;
      var j2 = 0;
      while (i2 < n && j2 < m) {
        if (keysA[prefix + i2] === keysB[prefix + j2]) {
          ops.push({ type: "equal", line: midA[i2] });
          i2 += 1;
          j2 += 1;
        } else if (dp[(i2 + 1) * width + j2] >= dp[i2 * width + j2 + 1]) {
          ops.push({ type: "delete", line: midA[i2] });
          i2 += 1;
        } else {
          ops.push({ type: "insert", line: midB[j2] });
          j2 += 1;
        }
      }
      while (i2 < n) {
        ops.push({ type: "delete", line: midA[i2] });
        i2 += 1;
      }
      while (j2 < m) {
        ops.push({ type: "insert", line: midB[j2] });
        j2 += 1;
      }
    } else {
      for (var da = 0; da < n; da += 1) {
        ops.push({ type: "delete", line: midA[da] });
      }
      for (var ib = 0; ib < m; ib += 1) {
        ops.push({ type: "insert", line: midB[ib] });
      }
    }

    for (var s = 0; s < suffix; s += 1) {
      ops.push({ type: "equal", line: linesA[linesA.length - suffix + s] });
    }

    // 给每行标注旧/新文本的行号：对比界面显示行号，onlyDiff 过滤后仍保留原始行号
    var oldNo = 0;
    var newNo = 0;
    ops.forEach(function (op) {
      if (op.type === "delete") {
        oldNo += 1;
        op.oldNo = oldNo;
      } else if (op.type === "insert") {
        newNo += 1;
        op.newNo = newNo;
      } else {
        oldNo += 1;
        newNo += 1;
        op.oldNo = oldNo;
        op.newNo = newNo;
      }
    });

    var added = 0;
    var removed = 0;
    var unchanged = 0;
    ops.forEach(function (op) {
      if (op.type === "insert") {
        added += 1;
      } else if (op.type === "delete") {
        removed += 1;
      } else {
        unchanged += 1;
      }
    });
    var identical = added === 0 && removed === 0;
    var displayOps = onlyDiff
      ? ops.filter(function (op) {
          return op.type !== "equal";
        })
      : ops;

    var output = "";
    if (!identical) {
      var outLines = ["--- 旧文本", "+++ 新文本"];
      displayOps.forEach(function (op) {
        var sign = op.type === "delete" ? "- " : op.type === "insert" ? "+ " : "  ";
        outLines.push(sign + op.line);
      });
      output = outLines.join("\n");
    }

    return {
      ok: true,
      output: output,
      diff: {
        empty: false,
        identical: identical,
        onlyDiff: onlyDiff,
        ops: displayOps,
        stats: { added: added, removed: removed, unchanged: unchanged }
      }
    };
  }

  /**
   * 行内词级差异：把两行切成 token（连续空白 / 英文数字词 / 单字符），
   * 剥掉公共前缀与后缀，中间段标记为 changed；中文按单字 token 处理。
   * 返回 { old: [{text, changed}], new: [{text, changed}] }，供对比界面在变更行内高亮变化部分。
   */
  function tokenizeForWordDiff(line) {
    return String(line === undefined || line === null ? "" : line).match(/\s+|[A-Za-z0-9_]+|[^\sA-Za-z0-9_]/g) || [];
  }

  function diffWords(oldLine, newLine) {
    var a = tokenizeForWordDiff(oldLine);
    var b = tokenizeForWordDiff(newLine);
    var prefix = 0;
    while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
      prefix += 1;
    }
    var suffix = 0;
    while (
      suffix < a.length - prefix &&
      suffix < b.length - prefix &&
      a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
    ) {
      suffix += 1;
    }
    function buildParts(tokens) {
      var parts = [];
      if (prefix > 0) {
        parts.push({ text: tokens.slice(0, prefix).join(""), changed: false });
      }
      var middle = tokens.slice(prefix, tokens.length - suffix);
      if (middle.length > 0) {
        parts.push({ text: middle.join(""), changed: true });
      }
      if (suffix > 0) {
        parts.push({ text: tokens.slice(tokens.length - suffix).join(""), changed: false });
      }
      return parts;
    }
    return { old: buildParts(a), new: buildParts(b) };
  }

  global.ToolsCore = {
    normalizeNewlines: normalizeNewlines,
    parseColumnSeparator: parseColumnSeparator,
    sqlIn: sqlIn,
    sortLines: sortLines,
    regexProcess: regexProcess,
    encodeTime: encodeTime,
    jsonTool: jsonTool,
    parseDelimitedRows: parseDelimitedRows,
    renderTemplate: renderTemplate,
    renderInsert: renderInsert,
    renderInsertTemplate: renderInsertTemplate,
    diffText: diffText,
    diffWords: diffWords
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
