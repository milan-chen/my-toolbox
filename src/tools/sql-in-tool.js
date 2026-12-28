/*
 * 工具：SQL IN 列表 / 元组生成。
 * 输入一列值（每行一个）或每行多列，输出可直接粘进 SQL 的 'a', 'b' 或 ('a', 'b'), 形式。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    mode: "list",
    quote: "single",
    columnSeparator: "\\t",
    dedupe: true,
    trimValues: true,
    skipEmptyLines: true,
    escapeQuotes: true,
    nullIfEmpty: false,
    trailingSemicolon: false
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="sqlMode">输出形式</label>
      <select id="sqlMode" class="select">
        <option value="list">列表（用于 IN）</option>
        <option value="in">带括号 (...)</option>
        <option value="tuple">元组（每行多列）</option>
      </select>
      <label class="field-label" for="sqlQuote">引号</label>
      <select id="sqlQuote" class="select">
        <option value="single">单引号 '</option>
        <option value="double">双引号 "</option>
        <option value="none">不引用（数字等）</option>
      </select>
      <label class="field-label" id="sqlColumnSepLabel" for="sqlColumnSep">列分隔符</label>
      <select id="sqlColumnSep" class="select">
        <option value="\\t">Tab</option>
        <option value=",">逗号 ,</option>
        <option value="|">竖线 |</option>
      </select>
      <label class="chk" title="按值去重，保留首次出现的顺序"><input id="sqlDedupe" type="checkbox"> 去重</label>
      <label class="chk" title="去掉每个值/单元格首尾空白"><input id="sqlTrimValues" type="checkbox"> 去首尾空格</label>
      <label class="chk" title="跳过空白行"><input id="sqlSkipEmptyLines" type="checkbox"> 跳过空行</label>
      <label class="chk" title="把值里的引号按 SQL 规则写两次"><input id="sqlEscapeQuotes" type="checkbox"> 转义引号</label>
      <label class="chk" title="空单元格/空值输出 NULL，而不是空字符串"><input id="sqlNullIfEmpty" type="checkbox"> 空值转 NULL</label>
      <label class="chk" id="sqlTrailingLabel" title="元组模式下在最后加 ;"><input id="sqlTrailingSemicolon" type="checkbox"> 末尾加分号</label>
    </div>
  `;

  Toolbox.tools.push({
    id: "sql-in",
    label: "SQL IN",
    group: "数据格式",
    desc: "列值转 IN 列表或 SQL 元组",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6"/><path d="M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6"/></svg>',
    defaultState: DEFAULT_STATE,
    example: {
      state: {
        mode: "list",
        quote: "single",
        columnSeparator: "\\t",
        dedupe: true,
        trimValues: true,
        skipEmptyLines: true,
        escapeQuotes: true,
        nullIfEmpty: false,
        trailingSemicolon: false
      },
      input: "1001\n1002\n1002\n1003"
    },
    placeholders: {
      input: "每行一个值；元组模式下每行多列（默认 Tab 分隔）\n1001\n1002\n或：\n1001\t张三\n1002\t李四",
      output: "'1001', '1002'"
    },
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        mode: $("#sqlMode"),
        quote: $("#sqlQuote"),
        columnSep: $("#sqlColumnSep"),
        columnSepLabel: $("#sqlColumnSepLabel"),
        dedupe: $("#sqlDedupe"),
        trimValues: $("#sqlTrimValues"),
        skipEmptyLines: $("#sqlSkipEmptyLines"),
        escapeQuotes: $("#sqlEscapeQuotes"),
        nullIfEmpty: $("#sqlNullIfEmpty"),
        trailingSemicolon: $("#sqlTrailingSemicolon"),
        trailingLabel: $("#sqlTrailingLabel")
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.mode.value = state.mode;
      els.quote.value = state.quote;
      els.columnSep.value = state.columnSeparator;
      els.dedupe.checked = state.dedupe !== false;
      els.trimValues.checked = state.trimValues !== false;
      els.skipEmptyLines.checked = state.skipEmptyLines !== false;
      els.escapeQuotes.checked = state.escapeQuotes !== false;
      els.nullIfEmpty.checked = state.nullIfEmpty === true;
      els.trailingSemicolon.checked = state.trailingSemicolon === true;

      function syncModeDependents() {
        const isTuple = els.mode.value === "tuple";
        els.columnSep.disabled = !isTuple;
        els.columnSepLabel.classList.toggle("field-disabled", !isTuple);
        els.trailingSemicolon.disabled = !isTuple;
        els.trailingLabel.classList.toggle("field-disabled", !isTuple);
      }

      function readState() {
        return {
          mode: els.mode.value,
          quote: els.quote.value,
          columnSeparator: els.columnSep.value,
          dedupe: els.dedupe.checked,
          trimValues: els.trimValues.checked,
          skipEmptyLines: els.skipEmptyLines.checked,
          escapeQuotes: els.escapeQuotes.checked,
          nullIfEmpty: els.nullIfEmpty.checked,
          trailingSemicolon: els.trailingSemicolon.checked
        };
      }

      function onOptionChange() {
        syncModeDependents();
        shell.saveToolState();
        shell.recompute();
      }

      for (const el of [
        els.mode,
        els.quote,
        els.columnSep,
        els.dedupe,
        els.trimValues,
        els.skipEmptyLines,
        els.escapeQuotes,
        els.nullIfEmpty,
        els.trailingSemicolon
      ]) {
        el.addEventListener("change", onOptionChange);
      }
      syncModeDependents();

      return {
        getState: readState,
        compute(input) {
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          const result = ToolsCore.sqlIn(input, readState());
          if (!result.ok) {
            return { output: "", hint: "请选择列分隔符" };
          }
          return { output: result.output, hint: "" };
        }
      };
    }
  });
})();
