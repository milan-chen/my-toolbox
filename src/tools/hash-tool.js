/*
 * 工具：哈希摘要。
 * 输入文本一次输出 MD5 / SHA-256 / SHA-512（带标签逐行显示），不需要切算法。
 * 从原「编码/时间」拆出，纯逻辑在 tools-core/hash.js 的 hashText()。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const PLACEHOLDERS = {
    input: "hello",
    output:
      "MD5     5d41402abc4b2a76b9719d911017c592\nSHA-256 2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824\nSHA-512 9b71d224bd62f3785d96d46ad3ea3d73319bfbc2890caadae2dff72519673ca72323c3d99ba5c11d7c7acc6e14b8c5da0c4663475c2e5c3adef46f73bcdec043"
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <span class="action-label">按原始文本 UTF-8 计算，空格和换行都会参与（不会自动 trim）</span>
    </div>
  `;

  Toolbox.tools.push({
    id: "hash",
    label: "哈希摘要",
    group: "开发辅助",
    desc: "MD5 / SHA-256 / SHA-512 一次计算",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9h15M4 15h15"/><path d="M10 4 8 20M16 4l-2 16"/></svg>',
    example: { input: "hello" },
    placeholders: PLACEHOLDERS,
    mount(container) {
      container.innerHTML = CONTROLS_HTML;

      return {
        getState() {
          return {};
        },
        compute(input) {
          // 只有完全为空才不出结果：纯空格/换行本身也是可哈希的输入
          if (input === "") {
            return { output: "", hint: "" };
          }
          const result = ToolsCore.hashText(input);
          if (!result.ok) {
            return { output: "", hint: `摘要计算失败：${result.error || "未知错误"}` };
          }
          return { output: result.output, hint: "" };
        }
      };
    }
  });
})();
