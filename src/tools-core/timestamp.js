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

  // 一行输入既可能是时间戳（纯数字）也可能是日期：纯数字走时间戳解析（遵守输入单位选项），
  // 其余走日期解析（按所选时区解释）。kind 用于出错时区分错误码（INVALID_TIMESTAMP / INVALID_DATE）。
  function parseTimeLine(line, opts) {
    var trimmed = line.trim();
    if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
      var ts = parseTimestampValue(trimmed, opts.timestampUnit || "auto");
      return ts.ok ? { ok: true, millis: ts.millis } : { ok: false, kind: "timestamp" };
    }
    var dt = parseDateLine(line, opts.timeZone);
    return dt.ok ? { ok: true, millis: dt.millis } : { ok: false, kind: "date" };
  }

  function nonEmptyLines(text) {
    return normalizeNewlines(text)
      .replace(/\n$/, "")
      .split("\n")
      .filter(function (line) {
        return line.trim() !== "";
      });
  }

  // 差值拆成「天 时 分 秒 毫秒」：为 0 的单位不输出（全是 0 时输出 0 毫秒），负值整体带负号
  function formatDuration(ms) {
    var sign = ms < 0 ? "-" : "";
    var rest = Math.abs(ms);
    var units = [
      [86400000, "天"],
      [3600000, "小时"],
      [60000, "分"],
      [1000, "秒"],
      [1, "毫秒"]
    ];
    var parts = [];
    for (var i = 0; i < units.length; i += 1) {
      var value = Math.floor(rest / units[i][0]);
      rest -= value * units[i][0];
      if (value > 0) {
        parts.push(value + " " + units[i][1]);
      }
    }
    if (parts.length === 0) {
      return "0 毫秒";
    }
    return sign + parts.join(" ");
  }

  // 总秒数：能整除秒时输出整数（-5），否则保留最多 3 位小数（0.123），去掉尾随 0
  function formatSecondsValue(ms) {
    if (ms % 1000 === 0) {
      return String(ms / 1000);
    }
    return String(Number((ms / 1000).toFixed(3)));
  }

  var OFFSET_UNITS = { w: 604800000, d: 86400000, h: 3600000, m: 60000, s: 1000, ms: 1 };

  // 偏移语法规约：至少一个「[+-]数字+单位」，单位 w/d/h/m/s/ms（大小写不敏感，ms 必须排在 m 前面才能优先匹配），
  // 允许复合写法如 +1d2h30m、+1d-12h。返回毫秒数；非法返回 null。
  function parseOffsetSpec(spec) {
    var rest = spec;
    var total = 0;
    var count = 0;
    while (rest.length > 0) {
      var match = /^([+-]?)(\d+)(ms|w|d|h|m|s)/i.exec(rest);
      if (!match) {
        return null;
      }
      var sign = match[1] === "-" ? -1 : 1;
      total += sign * Number(match[2]) * OFFSET_UNITS[match[3].toLowerCase()];
      count += 1;
      rest = rest.slice(match[0].length);
    }
    return count > 0 ? total : null;
  }

  // 一行「时间 + 偏移」：偏移必须放在行尾并以空白与时间分隔。
  // 日期本身含空格（2023-11-15 06:13:20），所以用非贪婪前缀 + 行尾锚定，从末尾反推偏移部分。
  function parseOffsetLine(line, opts) {
    var trimmed = line.trim();
    var match = /^(.*?)\s+([+-]?(?:\d+(?:ms|w|d|h|m|s))(?:[+-]?\d+(?:ms|w|d|h|m|s))*)$/i.exec(trimmed);
    if (!match) {
      // 区分「偏移写法错」和「连时间都没有」：能解析出时间就报偏移错，否则也归为偏移缺失（提示示例更明确）
      return { ok: false, error: "INVALID_OFFSET" };
    }
    var offsetMs = parseOffsetSpec(match[2]);
    if (offsetMs === null) {
      return { ok: false, error: "INVALID_OFFSET" };
    }
    var base = parseTimeLine(match[1], opts);
    if (!base.ok) {
      return { ok: false, error: base.kind === "timestamp" ? "INVALID_TIMESTAMP" : "INVALID_DATE" };
    }
    // Date 可表示范围约 ±8.64e15 毫秒，超出后 formatDateInTimeZone 会得到 NaN
    var target = base.millis + offsetMs;
    if (!Number.isFinite(target) || Math.abs(target) > 8.64e15) {
      return { ok: false, error: "OUT_OF_RANGE" };
    }
    return { ok: true, millis: target };
  }

  /**
   * 时间戳转换统一入口。
   * mode: ts-to-date | date-to-ts | duration（时间差）| date-offset（日期加减）| now（获取当前时间戳）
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

    if (mode === "duration") {
      if (!rawInput.trim()) {
        return { ok: true, output: "" };
      }
      var durationLines = nonEmptyLines(rawInput);
      // 必须恰好两行：多行差值没有唯一语义，少一行也无法做差，直接报错而不是猜
      if (durationLines.length !== 2) {
        return { ok: false, error: "NEED_TWO_LINES", count: durationLines.length, output: "" };
      }
      var parsedTimes = [];
      for (var d = 0; d < 2; d += 1) {
        var parsedTime = parseTimeLine(durationLines[d], opts);
        if (!parsedTime.ok) {
          return { ok: false, error: "INVALID_TIME", line: d + 1, value: durationLines[d], output: "" };
        }
        parsedTimes.push(parsedTime.millis);
      }
      var diffMs = parsedTimes[1] - parsedTimes[0];
      var showMs = opts.showMillis === true;
      return {
        ok: true,
        output: [
          "时间 A  " + formatDateInTimeZone(parsedTimes[0], opts.timeZone, showMs),
          "时间 B  " + formatDateInTimeZone(parsedTimes[1], opts.timeZone, showMs),
          "差值  " + formatDuration(diffMs),
          "差值（毫秒）  " + diffMs,
          "差值（秒）  " + formatSecondsValue(diffMs)
        ].join("\n")
      };
    }

    if (mode === "date-offset") {
      if (!rawInput.trim()) {
        return { ok: true, output: "" };
      }
      var offsetLines = nonEmptyLines(rawInput);
      var blocks = [];
      for (var k = 0; k < offsetLines.length; k += 1) {
        var offsetResult = parseOffsetLine(offsetLines[k], opts);
        if (!offsetResult.ok) {
          return { ok: false, error: offsetResult.error, line: k + 1, value: offsetLines[k], output: "" };
        }
        blocks.push(
          [
            "结果  " + formatDateInTimeZone(offsetResult.millis, opts.timeZone, opts.showMillis === true),
            "时间戳（秒）  " + Math.floor(offsetResult.millis / 1000),
            "时间戳（毫秒）  " + offsetResult.millis
          ].join("\n")
        );
      }
      // 多行批量时块间空行分隔，单行时无空行，便于直接复制
      return { ok: true, output: blocks.join("\n\n") };
    }

    return { ok: false, error: "UNKNOWN_MODE", output: "" };
  }

  ToolsCore.timestampTool = timestampTool;
  // 时区换算/格式化供 cron.js 复用
  ToolsCore.zonedDateParts = zonedDateParts;
  ToolsCore.zonedWallTimeToEpoch = zonedWallTimeToEpoch;
  ToolsCore.formatDateInTimeZone = formatDateInTimeZone;
})(typeof globalThis !== "undefined" ? globalThis : this);
