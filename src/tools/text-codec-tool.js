/*
 * 工具：编码转换。
 * URL 编解码、Base64 编解码、Unicode(\uXXXX) 转义/反转义。
 * 从原「编码/时间」拆出：哈希摘要、时间戳转换各自独立成工具，这里只留编解码。
 * 纯逻辑在 tools-core/text-codec.js 的 textCodec()。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    mode: "url-encode",
    urlScope: "component",
    base64UrlSafe: false
  };

  const PLACEHOLDERS = {
    "url-encode": { input: "hello world & more", output: "hello%20world%20%26%20more" },
    "url-decode": { input: "%E4%BD%A0%E5%A5%BD%20world", output: "你好 world" },
    "base64-encode": { input: "你好", output: "5L2g5aW9" },
    "base64-decode": { input: "5L2g5aW9", output: "你好" },
    "unicode-escape": { input: "中文 a", output: "\\u4E2D\\u6587 a" },
    "unicode-unescape": { input: "\\u4E2D\\u6587 a", output: "中文 a" }
  };

  // 每个操作模式各配一份示例：填示例时按当前模式取对应输入
  const EXAMPLES = {
    "url-encode": { input: "hello world & 你好" },
    "url-decode": { input: "%E4%BD%A0%E5%A5%BD%20world" },
    "base64-encode": { input: "你好" },
    "base64-decode": { input: "5L2g5aW9" },
    "unicode-escape": { input: "中文 a" },
    "unicode-unescape": { input: "\\u4E2D\\u6587 a" }
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="field-label" for="codecMode">操作</label>
      <select id="codecMode" class="select">
        <option value="url-encode">URL 编码</option>
        <option value="url-decode">URL 解码</option>
        <option value="base64-encode">Base64 编码</option>
        <option value="base64-decode">Base64 解码</option>
        <option value="unicode-escape">Unicode 转义（→ \\uXXXX）</option>
        <option value="unicode-unescape">Unicode 反转义（\\uXXXX → 字符）</option>
      </select>

      <span class="field-group" data-show-for="url-encode">
        <label class="field-label" for="urlScope">范围</label>
        <select id="urlScope" class="select">
          <option value="component">参数值（encodeURIComponent）</option>
          <option value="uri">整个 URL（encodeURI）</option>
        </select>
      </span>

      <span class="field-group" data-show-for="base64-encode">
        <label class="chk" title="输出 - _ 并去掉末尾 =，适合放进 URL"><input id="base64UrlSafe" type="checkbox"> URL 安全（- _，去掉 =）</label>
      </span>
    </div>
  `;

  Toolbox.tools.push({
    id: "codec",
    label: "编码转换",
    group: "开发辅助",
    desc: "URL / Base64 / Unicode 编解码",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h14M15 5l3 3-3 3"/><path d="M20 16H6M9 13l-3 3 3 3"/></svg>',
    defaultState: DEFAULT_STATE,
    example(state) {
      const mode = state && EXAMPLES[state.mode] ? state.mode : "url-encode";
      return { state: { mode }, input: EXAMPLES[mode].input };
    },
    placeholders: PLACEHOLDERS["url-encode"],
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        mode: $("#codecMode"),
        urlScope: $("#urlScope"),
        base64UrlSafe: $("#base64UrlSafe"),
        groups: Array.from(container.querySelectorAll(".field-group"))
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.mode.value = ["url-encode", "url-decode", "base64-encode", "base64-decode", "unicode-escape", "unicode-unescape"].includes(
        state.mode
      )
        ? state.mode
        : "url-encode";
      els.urlScope.value = state.urlScope === "uri" ? "uri" : "component";
      els.base64UrlSafe.checked = state.base64UrlSafe === true;

      function syncModeDependents() {
        const mode = els.mode.value;
        for (const group of els.groups) {
          group.hidden = group.dataset.showFor.split(",").indexOf(mode) === -1;
        }
        const placeholder = PLACEHOLDERS[mode] || PLACEHOLDERS["url-encode"];
        shell.setPlaceholders(placeholder.input, placeholder.output);
      }

      function readState() {
        return {
          mode: els.mode.value,
          urlScope: els.urlScope.value,
          base64UrlSafe: els.base64UrlSafe.checked
        };
      }

      function onOptionChange() {
        syncModeDependents();
        shell.saveToolState();
        shell.recompute();
      }

      for (const el of [els.mode, els.urlScope, els.base64UrlSafe]) {
        el.addEventListener("change", onOptionChange);
      }
      syncModeDependents();

      function mapError(result) {
        if (result.error === "INVALID_URL_ENCODING") {
          return "不是合法的 URL 编码字符串";
        }
        if (result.error === "INVALID_BASE64") {
          return "不是合法的 Base64 字符串";
        }
        if (result.error === "INVALID_TEXT") {
          return `编码失败：${result.message || "包含无法编码的字符"}`;
        }
        return `转换失败：${result.error || "未知错误"}`;
      }

      return {
        getState: readState,
        compute(input) {
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          const result = ToolsCore.textCodec(input, readState());
          if (!result.ok) {
            return { output: "", hint: mapError(result) };
          }
          return { output: result.output, hint: "" };
        }
      };
    }
  });
})();
