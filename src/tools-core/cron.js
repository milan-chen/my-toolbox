/*
 * 工具箱纯逻辑：Cron 表达式解析（Chrome 扩展 / 单测共用）。
 * 支持：
 * - 5 段（Linux crontab）：分 时 日 月 周（秒固定 0）
 * - 6 段（Spring @Scheduled / Quartz）：秒 分 时 日 月 周
 * 语法：* ? a a-b a,b a-b/n *\/n a/n，月支持 JAN-DEC、周支持 SUN-SAT 缩写；
 * 周 0-7（0 和 7 都是周日）；日和同时受限时按标准 cron 语义取「或」。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上。
 * 加载前提：shared.js、timestamp.js 先于本文件加载（复用其时区换算/格式化函数，避免两套时区逻辑）。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};
  var zonedDateParts = ToolsCore.zonedDateParts;
  var zonedWallTimeToEpoch = ToolsCore.zonedWallTimeToEpoch;
  var formatDateInTimeZone = ToolsCore.formatDateInTimeZone;

  var FIELD_SPECS = {
    second: { label: "秒", min: 0, max: 59, names: null },
    minute: { label: "分", min: 0, max: 59, names: null },
    hour: { label: "时", min: 0, max: 23, names: null },
    dom: { label: "日", min: 1, max: 31, names: null },
    month: {
      label: "月",
      min: 1,
      max: 12,
      names: { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 }
    },
    dow: {
      label: "周",
      min: 0,
      max: 7,
      names: { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 }
    }
  };

  var WEEKDAY_NAMES = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

  function parseFieldValue(token, spec) {
    if (/^\d+$/.test(token)) {
      return Number(token);
    }
    if (spec.names && Object.prototype.hasOwnProperty.call(spec.names, token)) {
      return spec.names[token];
    }
    return null;
  }

  // 解析单段（如 "0/5"、"1,15-20"、"?"）为排序去重后的允许值数组
  function parseField(raw, spec) {
    var text = raw.trim().toUpperCase();
    if (!text) {
      return { ok: false, message: "存在空字段" };
    }
    // ? 是 Quartz/Spring 的「不限」，等价于 *
    var wildcard = text === "*" || text === "?";
    var values = {};
    var tokens = text.split(",");
    for (var ti = 0; ti < tokens.length; ti += 1) {
      var token = tokens[ti];
      if (!token) {
        return { ok: false, message: "包含空的列表项：" + raw };
      }
      var parts = token.split("/");
      if (parts.length > 2) {
        return { ok: false, message: "步长写法不正确：" + token };
      }
      var rangeText = parts[0];
      var step = 1;
      if (parts.length === 2) {
        if (!/^\d+$/.test(parts[1]) || Number(parts[1]) <= 0) {
          return { ok: false, message: "步长必须是正整数：" + token };
        }
        step = Number(parts[1]);
      }
      var from;
      var to;
      if (rangeText === "*" || rangeText === "?") {
        from = spec.min;
        to = spec.max;
      } else if (rangeText.indexOf("-") !== -1) {
        var bounds = rangeText.split("-");
        if (bounds.length !== 2) {
          return { ok: false, message: "范围写法不正确：" + token };
        }
        from = parseFieldValue(bounds[0], spec);
        to = parseFieldValue(bounds[1], spec);
        if (from === null || to === null) {
          return { ok: false, message: "包含非法值：" + token };
        }
        if (from > to) {
          return { ok: false, message: "范围起点大于终点：" + token };
        }
      } else {
        from = parseFieldValue(rangeText, spec);
        if (from === null) {
          return { ok: false, message: "包含非法值：" + token };
        }
        // a/n 表示从 a 到上限、步长 n
        to = parts.length === 2 ? spec.max : from;
      }
      if (from < spec.min || to > spec.max) {
        return { ok: false, message: "超出允许范围 " + spec.min + "-" + spec.max + "：" + token };
      }
      for (var v = from; v <= to; v += step) {
        values[v] = true;
      }
    }
    // 周字段：7 和 0 都是周日，统一归一化成 0（否则同一周会匹配两次）
    if (spec === FIELD_SPECS.dow && values[7]) {
      values[0] = true;
      delete values[7];
    }
    var list = Object.keys(values)
      .map(Number)
      .sort(function (x, y) {
        return x - y;
      });
    return { ok: true, values: list, wildcard: wildcard };
  }

  function parseCron(expression) {
    var text = String(expression === undefined || expression === null ? "" : expression)
      .trim()
      .replace(/\s+/g, " ");
    if (!text) {
      return { ok: false, message: "请输入 Cron 表达式" };
    }
    var fields = text.split(" ");
    var fieldCount = fields.length;
    if (fieldCount !== 5 && fieldCount !== 6) {
      return {
        ok: false,
        message: "Cron 表达式需要 5 段（分 时 日 月 周）或 6 段（秒 分 时 日 月 周），当前 " + fieldCount + " 段"
      };
    }
    var order =
      fieldCount === 5
        ? ["minute", "hour", "dom", "month", "dow"]
        : ["second", "minute", "hour", "dom", "month", "dow"];
    var parsed = { fieldCount: fieldCount, raw: fields };
    for (var i = 0; i < order.length; i += 1) {
      var key = order[i];
      var spec = FIELD_SPECS[key];
      var result = parseField(fields[i], spec);
      if (!result.ok) {
        return { ok: false, message: "第 " + (i + 1) + " 段（" + spec.label + "）：" + result.message };
      }
      parsed[key] = result.values;
      parsed[key + "Wildcard"] = result.wildcard;
    }
    if (fieldCount === 5) {
      parsed.second = [0];
      parsed.secondWildcard = false;
    }
    return { ok: true, parsed: parsed };
  }

  // 日/周匹配：两者都受限时取「或」（标准 cron 语义）；只受限一个时看那一个；否则全匹配
  function dayMatches(parsed, day, weekDay) {
    var domOk = parsed.dom.indexOf(day) !== -1;
    var dowOk = parsed.dow.indexOf(weekDay) !== -1;
    if (!parsed.domWildcard && !parsed.dowWildcard) {
      return domOk || dowOk;
    }
    if (!parsed.domWildcard) {
      return domOk;
    }
    if (!parsed.dowWildcard) {
      return dowOk;
    }
    return true;
  }

  // 某一天内第一个 >= minSec（当天秒偏移）的 时:分:秒 组合
  function findTimeOfDay(parsed, minSec) {
    var hours = parsed.hour;
    var minutes = parsed.minute;
    var seconds = parsed.second;
    for (var hi = 0; hi < hours.length; hi += 1) {
      var h = hours[hi];
      for (var mi = 0; mi < minutes.length; mi += 1) {
        var m = minutes[mi];
        for (var si = 0; si < seconds.length; si += 1) {
          var s = seconds[si];
          var secOfDay = h * 3600 + m * 60 + s;
          if (secOfDay >= minSec) {
            return { hour: h, minute: m, second: s, secOfDay: secOfDay };
          }
        }
      }
    }
    return null;
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  // 找严格晚于 afterMs 的下一次触发时刻（毫秒）
  function findNext(parsed, afterMs, timeZone) {
    // 从 afterMs 之后的下一个整秒开始（毫秒部分不参与 cron 匹配）
    var baseMs = Math.floor(afterMs / 1000) * 1000 + 1000;
    var parts = zonedDateParts(baseMs, timeZone);
    var year = parts.year;
    var month = parts.month;
    var day = parts.day;
    var minSec = parts.hour * 3600 + parts.minute * 60 + parts.second;
    // 上限 8 年：覆盖闰年（最多隔 8 年）和星期组合的完整循环，
    // 像 `0 0 0 31 2 *` 这种永不存在的日期会有限返回 null 而不是死循环
    var maxDays = 366 * 8;
    for (var d = 0; d < maxDays; d += 1) {
      var weekDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
      if (parsed.month.indexOf(month) !== -1 && dayMatches(parsed, day, weekDay)) {
        var cursorSec = minSec;
        while (cursorSec <= 86399) {
          var found = findTimeOfDay(parsed, cursorSec);
          if (!found) {
            break;
          }
          var epoch = zonedWallTimeToEpoch(
            { year: year, month: month, day: day, hour: found.hour, minute: found.minute, second: found.second },
            timeZone,
            0
          );
          if (Number.isFinite(epoch)) {
            var check = zonedDateParts(epoch, timeZone);
            // 夏令时跳过的本地时间（如 02:30 不存在）会被归一化，回读不一致就跳过这个组合
            if (
              check.year === year &&
              check.month === month &&
              check.day === day &&
              check.hour === found.hour &&
              check.minute === found.minute &&
              check.second === found.second
            ) {
              return epoch;
            }
          }
          cursorSec = found.secOfDay + 1;
        }
      }
      minSec = 0;
      day += 1;
      if (day > daysInMonth(year, month)) {
        day = 1;
        month += 1;
        if (month > 12) {
          month = 1;
          year += 1;
        }
      }
    }
    return null;
  }

  function formatFieldValues(values, fieldKey, wildcard) {
    if (wildcard) {
      if (fieldKey === "second") return "每秒";
      if (fieldKey === "minute") return "每分钟";
      if (fieldKey === "hour") return "每小时";
      if (fieldKey === "dom") return "每天";
      if (fieldKey === "month") return "每月";
      if (fieldKey === "dow") return "不限";
    }
    if (fieldKey === "dow") {
      return values
        .map(function (v) {
          return WEEKDAY_NAMES[v];
        })
        .join("、");
    }
    return values.join(", ");
  }

  function resolveZoneLabel(timeZone) {
    if (!timeZone || timeZone === "local") {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      } catch {
        return "UTC";
      }
    }
    return timeZone;
  }

  function buildOutput(parsed, times, timeZone) {
    var lines = [];
    var segmentLabel = parsed.fieldCount === 6 ? "秒 分 时 日 月 周" : "分 时 日 月 周，秒固定 0";
    lines.push("表达式：" + parsed.raw.join(" ") + "（" + parsed.fieldCount + " 段：" + segmentLabel + "）");
    lines.push("时区：" + resolveZoneLabel(timeZone));
    lines.push("字段解析：");
    var fieldOrder =
      parsed.fieldCount === 6
        ? ["second", "minute", "hour", "dom", "month", "dow"]
        : ["minute", "hour", "dom", "month", "dow"];
    for (var i = 0; i < fieldOrder.length; i += 1) {
      var key = fieldOrder[i];
      lines.push("  " + FIELD_SPECS[key].label + "：" + formatFieldValues(parsed[key], key, parsed[key + "Wildcard"]));
    }
    lines.push("接下来 " + times.length + " 次执行时间：");
    for (var t = 0; t < times.length; t += 1) {
      lines.push(formatDateInTimeZone(times[t], timeZone, false));
    }
    return lines.join("\n");
  }

  /**
   * Cron 工具统一入口。
   * options: count（接下来几次，1-50，默认 5）、timeZone（默认 Asia/Shanghai）、now（毫秒，测试可注入）
   */
  function cronTool(text, options) {
    var opts = options || {};
    var parsedResult = parseCron(text);
    if (!parsedResult.ok) {
      return { ok: false, error: "INVALID_CRON", message: parsedResult.message, output: "" };
    }
    var parsed = parsedResult.parsed;
    var timeZone = opts.timeZone || "Asia/Shanghai";
    var count = Number(opts.count);
    if (!Number.isFinite(count) || count < 1) {
      count = 5;
    }
    count = Math.min(50, Math.floor(count));
    var now = typeof opts.now === "number" && Number.isFinite(opts.now) ? opts.now : Date.now();
    var times = [];
    var cursor = now;
    for (var i = 0; i < count; i += 1) {
      var next = findNext(parsed, cursor, timeZone);
      if (next === null) {
        break;
      }
      times.push(next);
      cursor = next;
    }
    if (times.length === 0) {
      return {
        ok: false,
        error: "NO_MATCH",
        message: "接下来 8 年内找不到匹配的执行时间（检查日/月组合，如 2 月 31 日不存在）",
        output: ""
      };
    }
    return { ok: true, output: buildOutput(parsed, times, timeZone), next: times };
  }

  ToolsCore.cronTool = cronTool;
})(typeof globalThis !== "undefined" ? globalThis : this);
