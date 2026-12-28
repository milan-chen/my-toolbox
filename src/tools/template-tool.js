/*
 * 工具：批量模板生成。
 * 三种生成方式：
 * - 单条多行 INSERT（默认）：多行多列数据 → INSERT INTO t (列...) VALUES (...), (...);
 * - 固定 INSERT 模板：粘贴完整 INSERT ... VALUES (...) 模板（里面混有固定 SQL/JSON 值，变量位置写占位符），
 *   数据只需提供变量列，前缀只输出一次；
 * - 模板（自定义）：每行数据按模板生成一段 SQL/代码，占位符 {0} 按列号 / ${列名} 按表头。
 * 纯逻辑在 ToolsCore.renderInsert() / renderInsertTemplate() / renderTemplate()。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    mode: "insert",
    delimiter: "auto",
    hasHeader: true,
    trimCells: true,
    skipEmptyRows: true,
    emptyAsNull: false,
    blankLineBetween: false,
    template: "",
    table: "",
    columns: "",
    insertQuote: "auto"
  };

  const PLACEHOLDERS = {
    insert: {
      input:
        "从 Excel 粘贴多行多列数据（自动识别 Tab/逗号/竖线/空白分隔）\norder_no\tamount\tstatus\nA001\t100\tPAID\nA002\t200\tREFUND",
      output:
        "INSERT INTO t_order (order_no, amount, status) VALUES\n('A001', 100, 'PAID'),\n('A002', 200, 'REFUND');"
    },
    template: {
      input:
        "从 Excel 粘贴多行多列数据（自动识别 Tab/逗号/竖线/空白分隔）\norder_no\tamount\tstatus\nA001\t100\tPAID\nA002\t200\tREFUND",
      output:
        "UPDATE t_order SET status='PAID' WHERE order_no='A001' AND amount=100;\nUPDATE t_order SET status='REFUND' WHERE order_no='A002' AND amount=200;"
    },
    "insert-template": {
      input:
        "只粘贴变量列（表头名对应模板里的 {变量}）\nuid\tsource_openid\n1001\topenid_aaa\n1002\topenid_bbb",
      output:
        "INSERT INTO t_user\n(id, openid, status)\nVALUES\n(1001, 'openid_aaa', 'NORMAL'),\n(1002, 'openid_bbb', 'NORMAL');"
    }
  };

  // 每个生成方式各配一份示例：填示例时按当前模式取对应输入与模板字段
  const EXAMPLES = {
    insert: {
      input: "order_no\tamount\tstatus\nA001\t100\tPAID\nA002\t200\tREFUND",
      state: { table: "t_order", columns: "", template: "" }
    },
    "insert-template": {
      input: "uid\tsource_openid\n1001\topenid_aaa\n1002\topenid_bbb",
      state: {
        table: "",
        template: "INSERT INTO t_user\n(id, openid, status)\nVALUES\n({uid}, {source_openid}, 'NORMAL'),"
      }
    },
    template: {
      input: "order_no\tamount\tstatus\nA001\t100\tPAID\nA002\t200\tREFUND",
      state: { template: "UPDATE t_order SET status='{2}' WHERE order_no='{0}' AND amount={1};" }
    }
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="tplMode">生成方式</label>
      <select id="tplMode" class="select">
        <option value="insert">单条多行 INSERT（VALUES）</option>
        <option value="insert-template">固定 INSERT 模板（只填变量）</option>
        <option value="template">模板（自定义）</option>
      </select>
      <label class="field-label" for="tplDelimiter">数据分隔</label>
      <select id="tplDelimiter" class="select">
        <option value="auto">自动识别（Tab/逗号/竖线/分号/空白）</option>
        <option value="\\t">Tab（Excel 粘贴）</option>
        <option value=",">逗号 ,</option>
        <option value="|">竖线 |</option>
        <option value=";">分号 ;</option>
        <option value="whitespace">连续空白（空格/制表符）</option>
      </select>
      <label class="chk" title="第一行当表头，不参与生成；INSERT 模式自动用表头当列名，模板模式可用 {列名} / \${列名} 引用列"><input id="tplHasHeader" type="checkbox"> 首行是表头</label>
      <label class="chk" title="去掉每个单元格首尾空格"><input id="tplTrimCells" type="checkbox"> 去单元格空格</label>
      <label class="chk" title="整行为空的数据行跳过"><input id="tplSkipEmptyRows" type="checkbox"> 跳过空行</label>
      <label class="chk" title="空单元格输出 NULL（而不是空字符串）"><input id="tplEmptyAsNull" type="checkbox"> 空值写 NULL</label>
      <label class="chk" data-show-for="template" title="每条数据生成的结果之间空一行"><input id="tplBlankLine" type="checkbox"> 结果间加空行</label>
      <span class="action-label" data-show-for="template">占位符：{0} {1} 按列号（从 0 开始）；\${列名} 按表头</span>
      <span class="action-label" data-show-for="insert-template">占位符：{变量} 按表头，或 {0} {1} 按列号；模板保留一行 VALUES (...) 元组</span>
    </div>
    <div class="toolbar" data-show-for="insert">
      <label class="field-label" for="tplTable">表名</label>
      <input id="tplTable" class="text-input text-input-wide" type="text" placeholder="例如：t_order 或 db.t_order" spellcheck="false" autocomplete="off">
      <label class="field-label" for="tplColumns">列名</label>
      <input id="tplColumns" class="text-input text-input-wide" type="text" placeholder="留空则用首行表头，如 order_no, amount, status" spellcheck="false" autocomplete="off">
    </div>
    <div class="toolbar" data-show-for="insert,insert-template">
      <label class="field-label" for="tplInsertQuote">值引号</label>
      <select id="tplInsertQuote" class="select">
        <option value="auto">自动（数字不加引号，其余加 '…'）</option>
        <option value="all">全部加引号（都当字符串）</option>
      </select>
      <span class="action-label" data-show-for="insert-template">写在单引号里的占位符（'{变量}'）原样替换并转义；不写引号则按这里自动加</span>
    </div>
    <div class="toolbar template-bar" data-show-for="template,insert-template">
      <label class="field-label" for="tplTemplate">模板</label>
      <textarea id="tplTemplate" class="template-textarea" spellcheck="false" autocomplete="off" placeholder="UPDATE t_order SET status='{2}' WHERE order_no='{0}' AND amount={1};"></textarea>
    </div>
  `;

  Toolbox.tools.push({
    id: "template",
    label: "模板",
    group: "数据格式",
    desc: "多行数据批量生成 SQL（INSERT / 自定义模板）",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16.5 9 5 9-5"/></svg>',
    defaultState: DEFAULT_STATE,
    exportFile: { ext: "sql" },
    example(state) {
      const mode = state && EXAMPLES[state.mode] ? state.mode : "insert";
      const entry = EXAMPLES[mode];
      return {
        state: Object.assign({ mode }, entry.state || {}),
        input: entry.input
      };
    },
    placeholders: PLACEHOLDERS.insert,
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        mode: $("#tplMode"),
        delimiter: $("#tplDelimiter"),
        hasHeader: $("#tplHasHeader"),
        trimCells: $("#tplTrimCells"),
        skipEmptyRows: $("#tplSkipEmptyRows"),
        emptyAsNull: $("#tplEmptyAsNull"),
        blankLineBetween: $("#tplBlankLine"),
        template: $("#tplTemplate"),
        table: $("#tplTable"),
        columns: $("#tplColumns"),
        insertQuote: $("#tplInsertQuote"),
        groups: Array.from(container.querySelectorAll("[data-show-for]"))
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      // 兼容旧版本默认值：旧状态里默认是 "\\t"（Tab）；新的自动识别对 Tab 数据同样会识别成 Tab
      if (state.delimiter === "\\t") {
        state.delimiter = "auto";
      }
      els.mode.value = ["insert", "insert-template", "template"].includes(state.mode)
        ? state.mode
        : "insert";
      els.delimiter.value = ["auto", "\\t", ",", "|", ";", "whitespace"].includes(state.delimiter)
        ? state.delimiter
        : "auto";
      els.hasHeader.checked = state.hasHeader !== false;
      els.trimCells.checked = state.trimCells !== false;
      els.skipEmptyRows.checked = state.skipEmptyRows !== false;
      els.emptyAsNull.checked = state.emptyAsNull === true;
      els.blankLineBetween.checked = state.blankLineBetween === true;
      els.template.value = typeof state.template === "string" ? state.template : "";
      els.table.value = typeof state.table === "string" ? state.table : "";
      els.columns.value = typeof state.columns === "string" ? state.columns : "";
      els.insertQuote.value = state.insertQuote === "all" ? "all" : "auto";

      function syncModeDependents() {
        const mode = els.mode.value;
        for (const group of els.groups) {
          group.hidden = group.dataset.showFor.split(",").indexOf(mode) === -1;
        }
        const placeholder = PLACEHOLDERS[mode] || PLACEHOLDERS.insert;
        shell.setPlaceholders(placeholder.input, placeholder.output);
        // 两个模式共用模板输入框，但示例不同：固定 INSERT 模板贴完整 INSERT，自定义模板贴每行片段
        els.template.placeholder =
          mode === "insert-template"
            ? "INSERT INTO t_order\n(order_no, amount, status)\nVALUES\n({order_no}, {amount}, 'PAID'),"
            : "UPDATE t_order SET status='{2}' WHERE order_no='{0}' AND amount={1};";
      }

      function readState() {
        return {
          mode: els.mode.value,
          delimiter: els.delimiter.value,
          hasHeader: els.hasHeader.checked,
          trimCells: els.trimCells.checked,
          skipEmptyRows: els.skipEmptyRows.checked,
          emptyAsNull: els.emptyAsNull.checked,
          blankLineBetween: els.blankLineBetween.checked,
          template: els.template.value,
          table: els.table.value,
          columns: els.columns.value,
          insertQuote: els.insertQuote.value
        };
      }

      function onOptionChange() {
        syncModeDependents();
        shell.saveToolState();
        shell.recompute();
      }

      for (const el of [
        els.mode,
        els.delimiter,
        els.hasHeader,
        els.trimCells,
        els.skipEmptyRows,
        els.emptyAsNull,
        els.blankLineBetween,
        els.insertQuote
      ]) {
        el.addEventListener("change", onOptionChange);
      }
      for (const el of [els.template, els.table, els.columns]) {
        el.addEventListener("input", onOptionChange);
      }
      syncModeDependents();

      function notice(hint) {
        return { output: "", hint };
      }

      return {
        getState: readState,
        compute(input) {
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          const current = readState();

          if (current.mode === "insert-template") {
            if (!current.template.trim()) {
              return notice("请粘贴 INSERT 模板");
            }
            const result = ToolsCore.renderInsertTemplate(input, current);
            if (!result.ok) {
              if (result.error === "EMPTY_TEMPLATE") {
                return notice("请粘贴 INSERT 模板");
              }
              if (result.error === "EMPTY_DELIMITER") {
                return notice("请选择数据分隔符");
              }
              if (result.error === "TEMPLATE_ERROR") {
                return notice(result.message || "模板处理失败");
              }
              if (result.message) {
                return notice(result.message);
              }
              return notice(`INSERT 模板处理失败：${result.error || "未知错误"}`);
            }
            if (result.rows === 0) {
              return notice("没有可用的数据行（检查是否只有表头、分隔符或列数是否匹配）");
            }
            return { output: result.output, hint: "" };
          }

          if (current.mode === "template") {
            if (!current.template.trim()) {
              return notice("请输入模板");
            }
            const result = ToolsCore.renderTemplate(input, current);
            if (!result.ok) {
              if (result.error === "EMPTY_TEMPLATE") {
                return notice("请输入模板");
              }
              if (result.error === "EMPTY_DELIMITER") {
                return notice("请选择数据分隔符");
              }
              if (result.error === "TEMPLATE_ERROR") {
                return notice(result.message || "模板处理失败");
              }
              return notice(`模板处理失败：${result.error || "未知错误"}`);
            }
            if (result.rows === 0) {
              return notice("没有可用的数据行（检查是否只有表头或启用了首行是表头）");
            }
            return { output: result.output, hint: "" };
          }

          // 单条多行 INSERT
          if (!current.table.trim()) {
            return notice("请输入表名");
          }
          const insert = ToolsCore.renderInsert(input, current);
          if (!insert.ok) {
            if (insert.error === "EMPTY_TABLE") {
              return notice("请输入表名");
            }
            if (insert.error === "EMPTY_DELIMITER") {
              return notice("请选择数据分隔符");
            }
            if (
              insert.error === "EMPTY_COLUMNS" ||
              insert.error === "EMPTY_COLUMN_NAME" ||
              insert.error === "COLUMN_MISMATCH"
            ) {
              return notice(insert.message || "列名或列数不匹配");
            }
            return notice(`INSERT 生成失败：${insert.error || "未知错误"}`);
          }
          if (insert.rows === 0) {
            return notice("没有可用的数据行（检查是否只有表头、分隔符或列数是否匹配）");
          }
          return { output: insert.output, hint: "" };
        }
      };
    }
  });
})();
