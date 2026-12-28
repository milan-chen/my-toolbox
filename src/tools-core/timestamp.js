/*
 * 工具箱纯逻辑：时间戳 ↔ 日期转换（带时区）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上。
 * 加载前提：shared.js 先于本文件加载（提供 normalizeNewlines）。
 * 拆自原 encode-time.js：时间转换与编解码无关，独立成工具；
 * 时区换算/格式化函数同时导出给 cron.js 复用，避免两套时区逻辑不一致。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};
  var normalizeNewlines = ToolsCore.normalizeNewlines;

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
   * 时间戳转换统一入口。
   * mode: ts-to-date | date-to-ts | now（获取当前时间戳）
   * options.now 可注入当前毫秒时间便于单测（默认 Date.now()）
   */
  function timestampTool(text, options) {
    var opts = options || {};
    var mode = opts.mode || "ts-to-date";
    var rawInput = String(text === undefined || text === null ? "" : text);

    if (mode === "now") {
      var nowMs = typeof opts.now === "number" && Number.isFinite(opts.now) ? opts.now : Date.now();
      var zoneName = resolveTimeZone(opts.timeZone);
      var seconds = Math.floor(nowMs / 1000);
      return {
        ok: true,
        output:
          "当前时间（" +
          zoneName +
          "）  " +
          formatDateInTimeZone(nowMs, opts.timeZone, false) +
          "\n时间戳（秒）  " +
          seconds +
          "\n时间戳（毫秒）  " +
          nowMs,
        now: { millis: nowMs, seconds: seconds }
      };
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

  ToolsCore.timestampTool = timestampTool;
  // 时区换算/格式化供 cron.js 复用
  ToolsCore.zonedDateParts = zonedDateParts;
  ToolsCore.zonedWallTimeToEpoch = zonedWallTimeToEpoch;
  ToolsCore.formatDateInTimeZone = formatDateInTimeZone;
})(typeof globalThis !== "undefined" ? globalThis : this);
