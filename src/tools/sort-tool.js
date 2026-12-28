/*
 * 工具：文本排序 / 去重 / 清洗。
 * 支持自然排序、按长度排序、反转、大小写不敏感去重、行号与前后缀。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    sortMode: "none",
    dedupe: true,
    dedupeIgnoreCase: false,
    trimLines: true,
    removeEmptyLines: true,
    addLineNumber: false,
    prefix: "",
    suffix: ""
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="sortMode">排序</label>
      <select id="sortMode" class="select">
        <option value="none">保持原顺序</option>
        <option value="asc">升序（自然）</option>
        <option value="desc">降序（自然）</option>
        <option value="lengthAsc">长度升序</option>
        <option value="lengthDesc">长度降序</option>
        <option value="reverse">反转原顺序</option>
      </select>
      <label class="chk" title="按 key 去重，保留第一次出现的行"><input id="sortDedupe" type="checkbox"> 去重</label>
      <label class="chk" id="sortDedupeIgnoreCaseLabel" title="去重时忽略大小写（保留首次出现的写法）"><input id="sortDedupeIgnoreCase" type="checkbox"> 忽略大小写</label>
      <label class="chk" title="去掉每行首尾空白"><input id="sortTrimLines" type="checkbox"> 去首尾空格</label>
      <label class="chk" title="跳过空白行"><input id="sortRemoveEmptyLines" type="checkbox"> 去空行</label>
      <label class="chk" title="每行开头加 1. 2. 3. 行号"><input id="sortAddLineNumber" type="checkbox"> 加行号</label>
      <label class="field-label" for="sortPrefix">行首</label>
      <input id="sortPrefix" class="text-input" type="text" placeholder="前缀" spellcheck="false" autocomplete="off">
      <label class="field-label" for="sortSuffix">行尾</label>
      <input id="sortSuffix" class="text-input" type="text" placeholder="后缀" spellcheck="false" autocomplete="off">
    </div>
  `;

  Toolbox.tools.push({
    id: "sort-dedupe",
    label: "排序去重",
    group: "文本处理",
    desc: "多行文本排序、去重与清洗",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 20V5M4 8l3-3 3 3"/><path d="M17 4v15M14 16l3 3 3-3"/></svg>',
    defaultState: DEFAULT_STATE,
    example: {
      state: { sortMode: "asc", dedupe: true, trimLines: true, removeEmptyLines: true },
      input: "item10\nitem2\nitem2\n item1 \n\nitem3"
    },
    placeholders: {
      input: "每行一条\n b \n a \n a \n c",
      output: "b\na\nc"
    },
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        sortMode: $("#sortMode"),
        dedupe: $("#sortDedupe"),
        dedupeIgnoreCase: $("#sortDedupeIgnoreCase"),
        dedupeIgnoreCaseLabel: $("#sortDedupeIgnoreCaseLabel"),
        trimLines: $("#sortTrimLines"),
        removeEmptyLines: $("#sortRemoveEmptyLines"),
        addLineNumber: $("#sortAddLineNumber"),
        prefix: $("#sortPrefix"),
        suffix: $("#sortSuffix")
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.sortMode.value = state.sortMode;
      els.dedupe.checked = state.dedupe !== false;
      els.dedupeIgnoreCase.checked = state.dedupeIgnoreCase === true;
      els.trimLines.checked = state.trimLines !== false;
      els.removeEmptyLines.checked = state.removeEmptyLines !== false;
      els.addLineNumber.checked = state.addLineNumber === true;
      els.prefix.value = typeof state.prefix === "string" ? state.prefix : "";
      els.suffix.value = typeof state.suffix === "string" ? state.suffix : "";

      function syncDedupeDependents() {
        const enabled = els.dedupe.checked;
        els.dedupeIgnoreCase.disabled = !enabled;
        els.dedupeIgnoreCaseLabel.classList.toggle("field-disabled", !enabled);
      }

      function readState() {
        return {
          sortMode: els.sortMode.value,
          dedupe: els.dedupe.checked,
          dedupeIgnoreCase: els.dedupeIgnoreCase.checked,
          trimLines: els.trimLines.checked,
          removeEmptyLines: els.removeEmptyLines.checked,
          addLineNumber: els.addLineNumber.checked,
          prefix: els.prefix.value,
          suffix: els.suffix.value
        };
      }

      function onOptionChange() {
        syncDedupeDependents();
        shell.saveToolState();
        shell.recompute();
      }

      for (const el of [
        els.sortMode,
        els.dedupe,
        els.dedupeIgnoreCase,
        els.trimLines,
        els.removeEmptyLines,
        els.addLineNumber
      ]) {
        el.addEventListener("change", onOptionChange);
      }
      for (const el of [els.prefix, els.suffix]) {
        el.addEventListener("input", onOptionChange);
      }
      syncDedupeDependents();

      return {
        getState: readState,
        compute(input) {
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          return { output: ToolsCore.sortLines(input, readState()).output, hint: "" };
        }
      };
    }
  });
})();
