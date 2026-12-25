/*
 * 工具箱纯逻辑：文本对比（行级 diff）（Chrome 扩展 / 单测共用）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上，
 * 浏览器用 <script> 加载，Node 测试直接 require 后读 globalThis。
 * 加载前提：shared.js 先于本文件加载（浏览器按 app.html 的 <script> 顺序，Node 见 tests/tools_core.test.js）。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};
  var normalizeNewlines = ToolsCore.normalizeNewlines;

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

  ToolsCore.diffText = diffText;
  ToolsCore.diffWords = diffWords;
})(typeof globalThis !== "undefined" ? globalThis : this);
