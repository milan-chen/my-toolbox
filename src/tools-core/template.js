/*
 * 工具箱纯逻辑：批量模板生成（Chrome 扩展 / 单测共用）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上，
 * 浏览器用 <script> 加载，Node 测试直接 require 后读 globalThis。
 * 加载前提：shared.js 先于本文件加载（浏览器按 app.html 的 <script> 顺序，Node 见 tests/tools_core.test.js）。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};
  var normalizeNewlines = ToolsCore.normalizeNewlines;
  var parseColumnSeparator = ToolsCore.parseColumnSeparator;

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

  ToolsCore.parseDelimitedRows = parseDelimitedRows;
  // 供 csv-json.js 复用同一套分隔符识别 / 行解析
  ToolsCore.parseRowsForDelimiter = parseRowsForDelimiter;
  ToolsCore.detectTemplateDelimiter = detectTemplateDelimiter;
  ToolsCore.renderTemplate = renderTemplate;
  ToolsCore.renderInsert = renderInsert;
  ToolsCore.renderInsertTemplate = renderInsertTemplate;
})(typeof globalThis !== "undefined" ? globalThis : this);
