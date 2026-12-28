/*
 * 工具：SQL 美化。
 * 把压缩成一行的 SQL 格式化成：主要子句换行、列表逐项缩进、AND/OR 换行、关键字统一大小写。
 * 纯逻辑在 tools-core/sql-format.js 的 sqlFormat()（轻量 tokenizer，不做完整语法解析）。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    indent: "2",
    keywordCase: "upper"
  };

  const PLACEHOLDERS = {
    input: "select a.id, a.order_no, b.name from t_order a left join t_user b on a.uid = b.id where a.status = 'PAID' and a.amount > 100 order by a.id desc limit 10;",
    output:
      "SELECT\n  a.id,\n  a.order_no,\n  b.name\nFROM t_order a\nLEFT JOIN t_user b ON a.uid = b.id\nWHERE a.status = 'PAID'\n  AND a.amount > 100\nORDER BY\n  a.id DESC\nLIMIT 10;"
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="sqlIndent">缩进</label>
      <select id="sqlIndent" class="select">
        <option value="2">2 个空格</option>
        <option value="4">4 个空格</option>
        <option value="tab">Tab</option>
      </select>
      <label class="field-label" for="sqlKeywordCase">关键字</label>
      <select id="sqlKeywordCase" class="select">
        <option value="upper">大写（SELECT / FROM）</option>
        <option value="lower">小写（select / from）</option>
        <option value="keep">保持原样</option>
      </select>
    </div>
  `;

  Toolbox.tools.push({
    id: "sql-format",
    label: "SQL 美化",
    group: "数据格式",
    desc: "SQL 子句换行、列表缩进、关键字大小写统一",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16M8 9h12M8 13h12M8 17h8"/></svg>',
    defaultState: DEFAULT_STATE,
    exportFile: { ext: "sql" },
    example: {
      input:
        "select a.id, a.order_no, b.name, case when a.amount > 100 then 'HIGH' else 'LOW' end as level from t_order a left join t_user b on a.uid = b.id where a.status = 'PAID' and a.amount between 10 and 500 and b.deleted = 0 group by a.id, a.order_no, b.name order by a.id desc limit 10;"
    },
    placeholders: PLACEHOLDERS,
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        indent: $("#sqlIndent"),
        keywordCase: $("#sqlKeywordCase")
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.indent.value = ["2", "4", "tab"].includes(state.indent) ? state.indent : "2";
      els.keywordCase.value = ["upper", "lower", "keep"].includes(state.keywordCase) ? state.keywordCase : "upper";

      function readState() {
        return {
          indent: els.indent.value,
          keywordCase: els.keywordCase.value
        };
      }

      function onOptionChange() {
        shell.saveToolState();
        shell.recompute();
      }

      for (const el of [els.indent, els.keywordCase]) {
        el.addEventListener("change", onOptionChange);
      }

      return {
        getState: readState,
        compute(input) {
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          const result = ToolsCore.sqlFormat(input, readState());
          if (!result.ok) {
            return { output: "", hint: `SQL 格式化失败：${result.error || "未知错误"}` };
          }
          return { output: result.output, hint: "" };
        }
      };
    }
  });
})();
