/*
 * 工具箱纯逻辑：SQL 美化（格式化）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上。
 * 轻量 tokenizer + 行级美化，不是完整 SQL 解析器：
 * - 保留原样的：字符串（'', "", ``）、引号标识符、-- / 块注释、数字、运算符；
 * - 主要子句（SELECT / FROM / WHERE / JOIN / GROUP BY / ORDER BY / VALUES 等）换行；
 * - SELECT / GROUP BY / ORDER BY / SET / VALUES 的列表每项一行缩进；
 * - WHERE / HAVING / JOIN 的 AND、OR 换行缩进（BETWEEN ... AND ... 里的 AND 不拆）；
 * - 括号里的子查询递归缩进；函数调用、IN (...) 等保持在同一行。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};

  // 用于关键字大小写转换的 SQL 关键字表（不追求完备，覆盖日常 DML/DDL 常见词）
  var KEYWORDS = {};
  (
    "SELECT FROM WHERE GROUP BY ORDER HAVING LIMIT OFFSET UNION ALL DISTINCT DISTINCTROW AS ON USING JOIN LEFT RIGHT " +
    "INNER OUTER FULL CROSS NATURAL INSERT INTO VALUES UPDATE SET DELETE REPLACE CREATE ALTER DROP TABLE DATABASE " +
    "SCHEMA INDEX VIEW TRUNCATE RENAME ADD COLUMN CONSTRAINT PRIMARY FOREIGN KEY REFERENCES UNIQUE DEFAULT CHECK NOT " +
    "NULL IS IN EXISTS BETWEEN LIKE ILIKE RLIKE REGEXP AND OR XOR CASE WHEN THEN ELSE END ASC DESC WITH RECURSIVE " +
    "RETURNING WINDOW OVER PARTITION ROWS RANGE UNBOUNDED PRECEDING FOLLOWING CURRENT ROW FETCH FIRST NEXT ONLY TRUE " +
    "FALSE UNKNOWN ESCAPE COLLATE INTERVAL CAST CONVERT IF SQL_CALC_FOUND_ROWS COUNT SUM AVG MIN MAX"
  )
    .split(/\s+/)
    .forEach(function (word) {
      KEYWORDS[word] = true;
    });

  // 子句定义：words 是关键字序列（大小写不敏感），newlineAfter 表示关键字后换行让内容缩进
  var CLAUSE_DEFS = [
    { words: ["LEFT", "OUTER", "JOIN"] },
    { words: ["RIGHT", "OUTER", "JOIN"] },
    { words: ["FULL", "OUTER", "JOIN"] },
    { words: ["LEFT", "JOIN"] },
    { words: ["RIGHT", "JOIN"] },
    { words: ["INNER", "JOIN"] },
    { words: ["FULL", "JOIN"] },
    { words: ["CROSS", "JOIN"] },
    { words: ["NATURAL", "JOIN"] },
    { words: ["INSERT", "INTO"] },
    { words: ["DELETE", "FROM"] },
    { words: ["GROUP", "BY"], newlineAfter: true },
    { words: ["ORDER", "BY"], newlineAfter: true },
    { words: ["UNION", "ALL"] },
    { words: ["SELECT"], newlineAfter: true },
    { words: ["FROM"] },
    { words: ["WHERE"] },
    { words: ["HAVING"] },
    { words: ["LIMIT"] },
    { words: ["OFFSET"] },
    { words: ["UNION"] },
    { words: ["EXCEPT"] },
    { words: ["INTERSECT"] },
    { words: ["JOIN"] },
    { words: ["UPDATE"] },
    { words: ["DELETE"] },
    { words: ["INSERT"] },
    { words: ["VALUES"], newlineAfter: true },
    { words: ["SET"], newlineAfter: true },
    { words: ["RETURNING"], newlineAfter: true },
    { words: ["FETCH"] },
    { words: ["WINDOW"] }
  ];
  // 长短语优先匹配（LEFT OUTER JOIN 先于 LEFT JOIN / JOIN）
  CLAUSE_DEFS.sort(function (a, b) {
    return b.words.length - a.words.length;
  });

  // 这些子句里顶层逗号要换行（列表每项一行）
  var COMMA_BREAK_CLAUSES = {
    SELECT: true,
    "GROUP BY": true,
    "ORDER BY": true,
    SET: true,
    VALUES: true,
    RETURNING: true
  };

  // SELECT 后面紧跟这些修饰词时留在 SELECT 这一行（如 SELECT DISTINCT）
  var SELECT_MODIFIERS = {
    DISTINCT: true,
    ALL: true,
    DISTINCTROW: true,
    SQL_CALC_FOUND_ROWS: true
  };

  // 关键字里属于函数名的（COUNT(*) / CAST(x AS ...)）：后面紧跟 ( 时不加空格
  var FUNCTION_KEYWORDS = {
    COUNT: true,
    SUM: true,
    AVG: true,
    MIN: true,
    MAX: true,
    CAST: true,
    CONVERT: true,
    IF: true
  };

  function isKeywordUpper(upper) {
    return Object.prototype.hasOwnProperty.call(KEYWORDS, upper);
  }

  // 上一个 token 是操作符 / 左括号 / 逗号 / 关键字（如 = -1、SELECT -1）时，正负号属于数字
  function isUnarySignContext(tokens) {
    if (tokens.length === 0) {
      return true;
    }
    var prev = tokens[tokens.length - 1];
    if (prev.type === "operator") {
      return true;
    }
    if (prev.type === "punct" && (prev.value === "(" || prev.value === ",")) {
      return true;
    }
    if (prev.type === "word" && isKeywordUpper(prev.upper)) {
      return true;
    }
    return false;
  }

  function tokenizeSql(sql) {
    var tokens = [];
    var i = 0;
    var n = sql.length;
    var wordRe = /[A-Za-z_@$\u0080-\uFFFF][A-Za-z0-9_@$\u0080-\uFFFF]*/y;
    var numberRe = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/y;
    var opRe = /(?:<=>|->>|->|::|:=|<=|>=|<>|!=|==|\|\||&&|\^\^)/y;

    while (i < n) {
      var ch = sql.charAt(i);
      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }
      // -- 行注释
      if (ch === "-" && sql.charAt(i + 1) === "-") {
        var lineEnd = sql.indexOf("\n", i);
        if (lineEnd === -1) {
          lineEnd = n;
        }
        tokens.push({ type: "line-comment", value: sql.slice(i, lineEnd).replace(/\r$/, "") });
        i = lineEnd;
        continue;
      }
      // /* ... */ 块注释
      if (ch === "/" && sql.charAt(i + 1) === "*") {
        var blockEnd = sql.indexOf("*/", i + 2);
        var end = blockEnd === -1 ? n : blockEnd + 2;
        tokens.push({ type: "block-comment", value: sql.slice(i, end) });
        i = end;
        continue;
      }
      // 字符串 / 引号标识符：支持 '' "" `` 双写转义和反斜杠转义（MySQL）
      if (ch === "'" || ch === '"' || ch === "`") {
        var quote = ch;
        var j = i + 1;
        var closed = false;
        while (j < n) {
          var c = sql.charAt(j);
          if (c === "\\" && quote !== "`" && j + 1 < n) {
            j += 2;
            continue;
          }
          if (c === quote) {
            if (sql.charAt(j + 1) === quote) {
              j += 2;
              continue;
            }
            j += 1;
            closed = true;
            break;
          }
          j += 1;
        }
        // 未闭合的字符串也原样保留到结尾，不报错也不丢内容
        void closed;
        tokens.push({ type: quote === "'" ? "string" : "quoted", value: sql.slice(i, j) });
        i = j;
        continue;
      }
      // [方括号标识符]（SQL Server）
      if (ch === "[") {
        var bracketEnd = sql.indexOf("]", i + 1);
        var bracketStop = bracketEnd === -1 ? n : bracketEnd + 1;
        tokens.push({ type: "quoted", value: sql.slice(i, bracketStop) });
        i = bracketStop;
        continue;
      }
      // 数字（含小数、科学计数法）
      if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(sql.charAt(i + 1)))) {
        numberRe.lastIndex = i;
        var numMatch = numberRe.exec(sql);
        tokens.push({ type: "number", value: numMatch[0] });
        i += numMatch[0].length;
        continue;
      }
      // 负数字面量：-1 / +1（仅当正负号处于一元位置，避免把 a-1 吞成 a -1）
      if ((ch === "-" || ch === "+") && /[0-9]/.test(sql.charAt(i + 1)) && isUnarySignContext(tokens)) {
        numberRe.lastIndex = i + 1;
        var signedMatch = numberRe.exec(sql);
        tokens.push({ type: "number", value: ch + signedMatch[0] });
        i += 1 + signedMatch[0].length;
        continue;
      }
      // 单词（含中文等 Unicode 标识符）
      if (/[A-Za-z_@$\u0080-\uFFFF]/.test(ch)) {
        wordRe.lastIndex = i;
        var wordMatch = wordRe.exec(sql);
        var rawWord = wordMatch[0];
        tokens.push({ type: "word", value: rawWord, upper: rawWord.toUpperCase() });
        i += rawWord.length;
        continue;
      }
      // 标点
      if ("(),;.".indexOf(ch) !== -1) {
        tokens.push({ type: "punct", value: ch });
        i += 1;
        continue;
      }
      // 多字符运算符
      opRe.lastIndex = i;
      var opMatch = opRe.exec(sql);
      if (opMatch) {
        tokens.push({ type: "operator", value: opMatch[0] });
        i += opMatch[0].length;
        continue;
      }
      // 其余单字符按运算符保留（不认识的符号也不丢）
      tokens.push({ type: "operator", value: ch });
      i += 1;
    }
    return tokens;
  }

  function matchClauseAt(tokens, index, end) {
    for (var p = 0; p < CLAUSE_DEFS.length; p += 1) {
      var def = CLAUSE_DEFS[p];
      if (index + def.words.length > end) {
        continue;
      }
      var matched = true;
      for (var k = 0; k < def.words.length; k += 1) {
        var tk = tokens[index + k];
        if (!tk || tk.type !== "word" || tk.upper !== def.words[k]) {
          matched = false;
          break;
        }
      }
      if (matched) {
        return {
          words: def.words,
          canonical: def.words.join(" "),
          newlineAfter: def.newlineAfter === true
        };
      }
    }
    return null;
  }

  function findMatchingParen(tokens, openIndex, end) {
    var depth = 1;
    for (var idx = openIndex + 1; idx < end; idx += 1) {
      var tk = tokens[idx];
      if (tk.type !== "punct") {
        continue;
      }
      if (tk.value === "(") {
        depth += 1;
      } else if (tk.value === ")") {
        depth -= 1;
        if (depth === 0) {
          return idx;
        }
      }
    }
    return -1;
  }

  // 限定名里的关键字（如 t.order / order.id）当标识符处理，不转换大小写
  function shouldCaseKeyword(tokens, index) {
    var tk = tokens[index];
    if (tk.type !== "word" || !isKeywordUpper(tk.upper)) {
      return false;
    }
    var prev = tokens[index - 1];
    var next = tokens[index + 1];
    if (prev && prev.type === "punct" && prev.value === ".") {
      return false;
    }
    if (next && next.type === "punct" && next.value === ".") {
      return false;
    }
    return true;
  }

  function convertCase(word, keywordCase) {
    if (keywordCase === "lower") {
      return word.toLowerCase();
    }
    if (keywordCase === "keep") {
      return word;
    }
    return word.toUpperCase();
  }

  function isConditionClause(clause) {
    return clause === "WHERE" || clause === "HAVING" || /JOIN$/.test(clause);
  }

  /**
   * 格式化一段 token 区间，结果按 { level, text } 追加到 outLines。
   * 子查询会递归调用，baseLevel 控制缩进层级。
   */
  function formatSlice(tokens, start, end, baseLevel, keywordCase, outLines) {
    var i = start;
    var currentLine = "";
    var lineLevel = baseLevel;
    var prevToken = null;
    var clause = "";
    var depth = 0;
    var betweenPending = false;

    function flush() {
      if (currentLine.trim() !== "") {
        outLines.push({ level: lineLevel, text: currentLine.trim() });
      }
      currentLine = "";
      prevToken = null;
    }

    function startNewLine(level) {
      flush();
      lineLevel = level;
    }

    function appendWord(text) {
      if (currentLine !== "") {
        var noSpaceAfterPrev =
          prevToken &&
          ((prevToken.type === "punct" && (prevToken.value === "(" || prevToken.value === "[" || prevToken.value === ".")) ||
            (prevToken.type === "operator" && prevToken.value === "::"));
        if (!noSpaceAfterPrev) {
          currentLine += " ";
        }
      }
      currentLine += text;
    }

    function appendOpenParen() {
      if (currentLine !== "") {
        var noSpace = false;
        if (prevToken) {
          if (prevToken.type === "punct" && (prevToken.value === "(" || prevToken.value === "[" || prevToken.value === ".")) {
            noSpace = true;
          } else if (prevToken.type === "word") {
            // 函数调用：COUNT(；INSERT INTO t (列...) 这种表名后的列清单要空格
            var isFunctionLike = FUNCTION_KEYWORDS[prevToken.upper] === true || !isKeywordUpper(prevToken.upper);
            noSpace = isFunctionLike && clause !== "INSERT INTO";
          } else if (prevToken.type === "operator" && prevToken.value === "::") {
            noSpace = true;
          }
        }
        if (!noSpace) {
          currentLine += " ";
        }
      }
      currentLine += "(";
    }

    function appendOperator(value) {
      if (value === "::") {
        currentLine += "::";
        return;
      }
      // COUNT(*)、t.* 里的 * 紧贴前面的 ( 或 .
      var noSpaceBefore =
        value === "*" &&
        prevToken &&
        prevToken.type === "punct" &&
        (prevToken.value === "(" || prevToken.value === ".");
      if (!noSpaceBefore && currentLine !== "") {
        currentLine += " ";
      }
      currentLine += value;
    }

    while (i < end) {
      var token = tokens[i];

      if (token.type === "line-comment") {
        if (currentLine !== "") {
          currentLine += " " + token.value;
          flush();
        } else {
          outLines.push({ level: lineLevel, text: token.value });
        }
        i += 1;
        continue;
      }

      if (token.type === "block-comment") {
        if (token.value.indexOf("\n") !== -1) {
          flush();
          var commentLines = token.value.split(/\r?\n/);
          for (var ci = 0; ci < commentLines.length; ci += 1) {
            outLines.push({ level: lineLevel, text: commentLines[ci].trim() });
          }
        } else if (currentLine !== "") {
          currentLine += " " + token.value;
          prevToken = { type: "block-comment", value: token.value, upper: "" };
        } else {
          outLines.push({ level: lineLevel, text: token.value });
        }
        i += 1;
        continue;
      }

      if (token.type === "punct" && token.value === "(") {
        var nextTok = tokens[i + 1];
        // 子查询：(SELECT ...) / (WITH ...) 递归换行缩进
        if (nextTok && nextTok.type === "word" && (nextTok.upper === "SELECT" || nextTok.upper === "WITH")) {
          var closeIdx = findMatchingParen(tokens, i, end);
          if (closeIdx !== -1) {
            appendOpenParen();
            var openLevel = lineLevel;
            flush();
            formatSlice(tokens, i + 1, closeIdx, openLevel + 1, keywordCase, outLines);
            lineLevel = openLevel;
            currentLine = ")";
            prevToken = { type: "punct", value: ")", upper: "" };
            i = closeIdx + 1;
            continue;
          }
        }
        appendOpenParen();
        prevToken = { type: "punct", value: "(", upper: "" };
        depth += 1;
        i += 1;
        continue;
      }

      if (token.type === "punct" && token.value === ")") {
        currentLine += ")";
        prevToken = { type: "punct", value: ")", upper: "" };
        if (depth > 0) {
          depth -= 1;
        }
        i += 1;
        continue;
      }

      if (token.type === "punct" && token.value === ".") {
        currentLine += ".";
        prevToken = { type: "punct", value: ".", upper: "" };
        i += 1;
        continue;
      }

      if (token.type === "punct" && token.value === ";") {
        currentLine += ";";
        flush();
        clause = "";
        // 多条语句之间留一个空行
        if (i + 1 < end) {
          outLines.push({ level: 0, text: "" });
        }
        lineLevel = baseLevel;
        i += 1;
        continue;
      }

      if (token.type === "punct" && token.value === ",") {
        currentLine += ",";
        prevToken = { type: "punct", value: ",", upper: "" };
        if (depth === 0 && COMMA_BREAK_CLAUSES[clause]) {
          startNewLine(baseLevel + 1);
        }
        i += 1;
        continue;
      }

      if (token.type === "word" && depth === 0) {
        var clauseMatch = matchClauseAt(tokens, i, end);
        if (clauseMatch) {
          startNewLine(baseLevel);
          clause = clauseMatch.canonical;
          betweenPending = false;
          for (var k = 0; k < clauseMatch.words.length; k += 1) {
            var phraseTok = tokens[i + k];
            var phraseWord = shouldCaseKeyword(tokens, i + k)
              ? convertCase(phraseTok.value, keywordCase)
              : phraseTok.value;
            appendWord(phraseWord);
            prevToken = { type: "word", value: phraseWord, upper: phraseTok.upper };
          }
          i += clauseMatch.words.length;
          if (clauseMatch.canonical === "SELECT") {
            while (i < end && tokens[i].type === "word" && SELECT_MODIFIERS[tokens[i].upper]) {
              var modifierWord = convertCase(tokens[i].value, keywordCase);
              appendWord(modifierWord);
              prevToken = { type: "word", value: modifierWord, upper: tokens[i].upper };
              i += 1;
            }
          }
          if (clauseMatch.newlineAfter) {
            startNewLine(baseLevel + 1);
          }
          continue;
        }
      }

      if (token.type === "word") {
        if (depth === 0 && token.upper === "BETWEEN" && isConditionClause(clause)) {
          betweenPending = true;
        }
        if (
          depth === 0 &&
          (token.upper === "AND" || token.upper === "OR") &&
          isConditionClause(clause)
        ) {
          if (token.upper === "AND" && betweenPending) {
            // BETWEEN x AND y 里的 AND 不换行
            betweenPending = false;
          } else {
            startNewLine(baseLevel + 1);
          }
        }
        var wordText = shouldCaseKeyword(tokens, i) ? convertCase(token.value, keywordCase) : token.value;
        appendWord(wordText);
        prevToken = { type: "word", value: wordText, upper: token.upper };
        i += 1;
        continue;
      }

      if (token.type === "operator") {
        appendOperator(token.value);
        prevToken = { type: "operator", value: token.value, upper: "" };
        i += 1;
        continue;
      }

      // string / number / quoted
      appendWord(token.value);
      prevToken = { type: token.type, value: token.value, upper: "" };
      i += 1;
    }

    flush();
  }

  /**
   * SQL 美化统一入口。
   * options: { indent: "2" | "4" | "tab", keywordCase: "upper" | "lower" | "keep" }
   */
  function sqlFormat(text, options) {
    var opts = options || {};
    var indentUnit = opts.indent === "tab" ? "\t" : opts.indent === "4" ? "    " : "  ";
    var keywordCase = opts.keywordCase === "lower" ? "lower" : opts.keywordCase === "keep" ? "keep" : "upper";
    var rawInput = String(text === undefined || text === null ? "" : text);
    if (!rawInput.trim()) {
      return { ok: true, output: "" };
    }
    var tokens = tokenizeSql(rawInput);
    var lines = [];
    formatSlice(tokens, 0, tokens.length, 0, keywordCase, lines);
    // 去掉开头的空行（块注释/分号可能产生），保留语句间空行
    while (lines.length > 0 && lines[0].text === "") {
      lines.shift();
    }
    while (lines.length > 0 && lines[lines.length - 1].text === "") {
      lines.pop();
    }
    var output = lines
      .map(function (line) {
        return line.text === "" ? "" : indentUnit.repeat(line.level) + line.text;
      })
      .join("\n");
    return { ok: true, output: output };
  }

  ToolsCore.sqlFormat = sqlFormat;
})(typeof globalThis !== "undefined" ? globalThis : this);
