/*
 * 工具：JSON 工具集。
 * 格式化 / 压缩 / 校验 / JSONL ↔ JSON 数组 / 字符串转义反转义 / 递归提取某个 key 的值。
 * 纯逻辑在 tools-core/json.js 的 jsonTool()。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    mode: "format",
    indent: "2",
    sortKeys: false,
    wrapQuotes: true,
    key: "",
    dedupe: false
  };

  const PLACEHOLDERS = {
    format: {
      input: '{"name":"wol","tags":["a","b"]}',
      output: "格式化后的 JSON"
    },
    minify: {
      input: '{\n  "name": "wol",\n  "tags": ["a", "b"]\n}',
      output: '{"name":"wol","tags":["a","b"]}'
    },
    validate: {
      input: '{"name":"wol","tags":["a","b"]}',
      output: "JSON 合法 · 对象 · 2 个键"
    },
    "jsonl-to-array": {
      input: '{"id":1,"name":"a"}\n{"id":2,"name":"b"}',
      output: "[\n  {\n    \"id\": 1\n  }\n]"
    },
    "array-to-jsonl": {
      input: '[{"id":1,"name":"a"},{"id":2,"name":"b"}]',
      output: '{"id":1,"name":"a"}\n{"id":2,"name":"b"}'
    },
    escape: {
      input: 'a"b\n新的一行',
      output: '"a\\"b\\n新的一行"'
    },
    unescape: {
      input: '"a\\"b\\n新的一行"',
      output: 'a"b\n新的一行（真实换行）'
    },
    "extract-key": {
      input: '{"data":{"items":[{"id":1},{"id":2}]}}\n或每行一条 JSON',
      output: "1\n2"
    }
  };

  // 每个操作模式各配一份示例：填示例时按当前模式取对应输入
  const EXAMPLES = {
    format: { input: '{"b":1,"a":[1,2],"data":{"items":[{"id":1},{"id":2}],"id":3}}' },
    minify: { input: '{\n  "name": "wol",\n  "tags": ["a", "b"]\n}' },
    validate: { input: '{"name":"wol","tags":["a","b"]}' },
    "jsonl-to-array": { input: '{"id":1,"name":"a"}\n{"id":2,"name":"b"}' },
    "array-to-jsonl": { input: '[{"id":1,"name":"a"},{"id":2,"name":"b"}]' },
    escape: { input: 'a"b\n新的一行' },
    unescape: { input: '"a\\"b\\n新的一行"' },
    "extract-key": {
      input: '{"data":{"items":[{"id":1,"name":"a"},{"id":2,"name":"b"}],"id":3}}',
      state: { key: "id" }
    }
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="jsonMode">操作</label>
      <select id="jsonMode" class="select">
        <option value="format">格式化</option>
        <option value="minify">压缩</option>
        <option value="validate">校验</option>
        <option value="jsonl-to-array">JSONL → JSON 数组</option>
        <option value="array-to-jsonl">JSON 数组 → JSONL</option>
        <option value="escape">转义为 JSON 字符串</option>
        <option value="unescape">JSON 字符串反转义</option>
        <option value="extract-key">提取 key 的所有值</option>
      </select>

      <span class="field-group" data-show-for="format,jsonl-to-array">
        <label class="field-label" for="jsonIndent">缩进</label>
        <select id="jsonIndent" class="select">
          <option value="2">2 个空格</option>
          <option value="4">4 个空格</option>
          <option value="tab">Tab</option>
        </select>
      </span>

      <span class="field-group" data-show-for="format,minify">
        <label class="chk" title="递归按 key 字母序排序"><input id="jsonSortKeys" type="checkbox"> 排序键</label>
      </span>

      <span class="field-group" data-show-for="escape">
        <label class="chk" title="输出带两侧双引号的完整 JSON 字符串；取消勾选只保留转义后的内容"><input id="jsonWrapQuotes" type="checkbox"> 两侧加引号</label>
      </span>

      <span class="field-group" data-show-for="extract-key">
        <label class="field-label" for="jsonKey">键名</label>
        <input id="jsonKey" class="text-input text-input-wide" type="text" placeholder="例如：id / traceId" spellcheck="false" autocomplete="off">
        <label class="chk" title="提取出的值去重，保留首次出现顺序"><input id="jsonDedupe" type="checkbox"> 去重</label>
      </span>
    </div>
    <div class="toolbar tool-actions">
      <span class="action-label">对结果：</span>
      <button id="jsonBtnFormat" class="btn btn-sm" type="button" title="把右侧结果重新格式化为多行缩进">格式化</button>
      <button id="jsonBtnMinify" class="btn btn-sm" type="button" title="把右侧结果压缩为一行">压缩为一行</button>
      <button id="jsonBtnEscape" class="btn btn-sm" type="button" title="把右侧结果转义为 JSON 字符串（方便嵌入代码/日志）">转义为字符串</button>
      <button id="jsonBtnUnescape" class="btn btn-sm" type="button" title="把右侧 JSON 字符串还原为文本">反转义</button>
    </div>
  `;

  Toolbox.tools.push({
    id: "json",
    label: "JSON",
    group: "数据格式",
    desc: "格式化、JSONL 互转与提取 key",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4c-2 0-3 1-3 3v2c0 1.5-.7 2.4-2 3 1.3.6 2 1.5 2 3v2c0 2 1 3 3 3"/><path d="M15 4c2 0 3 1 3 3v2c0 1.5.7 2.4 2 3-1.3.6-2 1.5-2 3v2c0 2-1 3-3 3"/></svg>',
    defaultState: DEFAULT_STATE,
    exportFile: { ext: "json" },
    example(state) {
      const mode = state && EXAMPLES[state.mode] ? state.mode : "format";
      const entry = EXAMPLES[mode];
      return {
        state: Object.assign({ mode }, entry.state || {}),
        input: entry.input
      };
    },
    placeholders: PLACEHOLDERS.format,
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        mode: $("#jsonMode"),
        indent: $("#jsonIndent"),
        sortKeys: $("#jsonSortKeys"),
        wrapQuotes: $("#jsonWrapQuotes"),
        key: $("#jsonKey"),
        dedupe: $("#jsonDedupe"),
        btnFormat: $("#jsonBtnFormat"),
        btnMinify: $("#jsonBtnMinify"),
        btnEscape: $("#jsonBtnEscape"),
        btnUnescape: $("#jsonBtnUnescape"),
        groups: Array.from(container.querySelectorAll(".field-group"))
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.mode.value = state.mode;
      els.indent.value = ["2", "4", "tab"].includes(state.indent) ? state.indent : "2";
      els.sortKeys.checked = state.sortKeys === true;
      els.wrapQuotes.checked = state.wrapQuotes !== false;
      els.key.value = typeof state.key === "string" ? state.key : "";
      els.dedupe.checked = state.dedupe === true;

      function syncModeDependents() {
        const mode = els.mode.value;
        for (const group of els.groups) {
          group.hidden = group.dataset.showFor.split(",").indexOf(mode) === -1;
        }
        const placeholder = PLACEHOLDERS[mode] || PLACEHOLDERS.format;
        shell.setPlaceholders(placeholder.input, placeholder.output);
      }

      function readState() {
        return {
          mode: els.mode.value,
          indent: els.indent.value,
          sortKeys: els.sortKeys.checked,
          wrapQuotes: els.wrapQuotes.checked,
          key: els.key.value,
          dedupe: els.dedupe.checked
        };
      }

      function onOptionChange() {
        syncModeDependents();
        shell.saveToolState();
        shell.recompute();
      }

      for (const el of [els.mode, els.indent, els.sortKeys, els.wrapQuotes, els.dedupe]) {
        el.addEventListener("change", onOptionChange);
      }
      els.key.addEventListener("input", onOptionChange);
      syncModeDependents();

      // 对右侧结果继续做操作：格式化 → 压缩 → 转义 可以连续点按钮，不用复制再切换模式
      function applyOutputTransform(mode, successMessage) {
        const output = shell.getOutput();
        if (!output.trim()) {
          shell.toast("暂无可处理的 JSON");
          return;
        }
        const current = readState();
        let result;
        if (mode === "format") {
          result = ToolsCore.jsonTool(output, {
            mode: "format",
            indent: current.indent,
            sortKeys: current.sortKeys
          });
        } else if (mode === "minify") {
          result = ToolsCore.jsonTool(output, { mode: "minify", sortKeys: current.sortKeys });
        } else if (mode === "escape") {
          result = ToolsCore.jsonTool(output, { mode: "escape", wrapQuotes: current.wrapQuotes });
        } else {
          result = ToolsCore.jsonTool(output, { mode: "unescape" });
        }
        if (!result.ok) {
          shell.setHint(mapError(result));
          shell.toast("转换失败");
          return;
        }
        shell.setOutput(result.output);
        shell.setHint("");
        shell.updateStats();
        shell.toast(successMessage);
      }

      els.btnFormat.addEventListener("click", () => applyOutputTransform("format", "已格式化"));
      els.btnMinify.addEventListener("click", () => applyOutputTransform("minify", "已压缩为一行"));
      els.btnEscape.addEventListener("click", () => applyOutputTransform("escape", "已转义为 JSON 字符串"));
      els.btnUnescape.addEventListener("click", () => applyOutputTransform("unescape", "已反转义"));

      function mapError(result) {
        if (result.error === "INVALID_JSON") {
          if (result.line !== null && result.line !== undefined) {
            return `JSON 解析失败（第 ${result.line} 行）：${result.message || ""}`;
          }
          return `JSON 解析失败：${result.message || ""}`;
        }
        if (result.error === "INVALID_JSONL") {
          return `JSONL 第 ${result.line} 行解析失败：${result.message || ""}`;
        }
        if (result.error === "NOT_ARRAY") {
          return "输入不是 JSON 数组，无法转成 JSONL";
        }
        if (result.error === "INVALID_JSON_STRING") {
          return "不是合法的 JSON 字符串（需要带引号，或内容里的引号/换行已正确转义）";
        }
        if (result.error === "EMPTY_KEY") {
          return "请输入要提取的 key";
        }
        return `JSON 处理失败：${result.error || "未知错误"}`;
      }

      return {
        getState: readState,
        compute(input) {
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          const current = readState();
          const result = ToolsCore.jsonTool(input, current);
          if (!result.ok) {
            return { output: "", hint: mapError(result) };
          }
          if (current.mode === "extract-key" && result.count === 0) {
            return { output: "", hint: `没有找到 key：${current.key.trim()}` };
          }
          return { output: result.output, hint: "" };
        }
      };
    }
  });
})();
