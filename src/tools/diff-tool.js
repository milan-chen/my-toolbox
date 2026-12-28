/*
 * 工具：文本对比（行级 diff）。
 * 双输入布局由页面壳支持（tool.dualInput = true → 左侧旧文本 + 右侧新文本 + 下方彩色结果）；
 * 纯逻辑在 ToolsCore.diffText()，纯文本统一 diff 存在 output textarea 里供复制/保存。
 */
(function () {
  "use strict";

  const ToolsCore = globalThis.ToolsCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    ignoreWhitespace: false,
    ignoreCase: false,
    ignoreEmptyLines: false,
    onlyDiff: false
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="chk" title="比较时忽略每行首尾空格"><input id="diffIgnoreWhitespace" type="checkbox"> 忽略首尾空格</label>
      <label class="chk" title="比较时忽略大小写"><input id="diffIgnoreCase" type="checkbox"> 忽略大小写</label>
      <label class="chk" title="忽略空白行"><input id="diffIgnoreEmptyLines" type="checkbox"> 忽略空行</label>
      <label class="chk" title="只显示删除/新增的行，隐藏相同行"><input id="diffOnlyDiff" type="checkbox"> 只显示差异行</label>
      <span class="spacer"></span>
      <span class="action-label">左：旧文本，右：新文本</span>
      <button id="diffCopyChanged" class="btn btn-sm" type="button" title="只复制带 - / + 的差异行（统一 diff 格式）">复制差异行</button>
      <button id="diffSwap" class="btn btn-sm" type="button" title="交换左右两份文本">交换左右</button>
    </div>
  `;

  Toolbox.tools.push({
    id: "diff",
    label: "对比",
    group: "文本处理",
    desc: "左右文本行级对比与词级高亮",
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h2"/><path d="M15 4h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-2"/><path d="M12 3v18" stroke-dasharray="2 3"/></svg>',
    dualInput: true,
    defaultState: DEFAULT_STATE,
    example: {
      state: { ignoreWhitespace: false, ignoreCase: false, ignoreEmptyLines: false, onlyDiff: false },
      input: "select id, name from user where id = 1;\nselect id, name from user where id = 2;\nselect count(*) from user;",
      input2: "select id, name from user where id = 1;\nselect id, nickname from user where id = 2;\nselect count(*) from user;"
    },
    labels: {
      input: "旧文本（左）",
      input2: "新文本（右）",
      output: "对比结果"
    },
    placeholders: {
      input: "粘贴旧版本文本……",
      input2: "粘贴新版本文本……",
      output: "差异会显示在这里"
    },
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        ignoreWhitespace: $("#diffIgnoreWhitespace"),
        ignoreCase: $("#diffIgnoreCase"),
        ignoreEmptyLines: $("#diffIgnoreEmptyLines"),
        onlyDiff: $("#diffOnlyDiff"),
        copyChanged: $("#diffCopyChanged"),
        swap: $("#diffSwap")
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.ignoreWhitespace.checked = state.ignoreWhitespace === true;
      els.ignoreCase.checked = state.ignoreCase === true;
      els.ignoreEmptyLines.checked = state.ignoreEmptyLines === true;
      els.onlyDiff.checked = state.onlyDiff === true;

      function readState() {
        return {
          ignoreWhitespace: els.ignoreWhitespace.checked,
          ignoreCase: els.ignoreCase.checked,
          ignoreEmptyLines: els.ignoreEmptyLines.checked,
          onlyDiff: els.onlyDiff.checked
        };
      }

      function onOptionChange() {
        shell.saveToolState();
        shell.recompute();
      }

      for (const checkbox of [els.ignoreWhitespace, els.ignoreCase, els.ignoreEmptyLines, els.onlyDiff]) {
        checkbox.addEventListener("change", onOptionChange);
      }

      els.swap.addEventListener("click", () => {
        const left = shell.getInput();
        const right = shell.getInput2();
        shell.setInput(right);
        shell.setInput2(left);
        shell.persistInputSoon();
        shell.recompute();
        shell.toast("已交换左右");
      });

      els.copyChanged.addEventListener("click", async () => {
        const lines = shell
          .getOutput()
          .split("\n")
          .filter((line) => line.startsWith("- ") || line.startsWith("+ "));
        if (lines.length === 0) {
          shell.toast("没有差异行");
          return;
        }
        const ok = await shell.copyText(lines.join("\n"));
        shell.toast(ok ? `已复制 ${lines.length} 行差异` : "复制失败，请手动复制");
      });

      return {
        getState: readState,
        compute(input, input2) {
          const left = typeof input === "string" ? input : "";
          const right = typeof input2 === "string" ? input2 : "";
          if (!left.trim() && !right.trim()) {
            return {
              output: "",
              hint: "",
              diff: {
                empty: true,
                identical: true,
                onlyDiff: els.onlyDiff.checked,
                ops: [],
                stats: { added: 0, removed: 0, unchanged: 0 }
              }
            };
          }
          const result = ToolsCore.diffText(left, right, readState());
          return { output: result.output, hint: "", diff: result.diff };
        },
        // 页面壳调用：把 diff 渲染成带颜色的 DOM（全部用 textContent 构建，避免文本里的 HTML 被解析）
        renderOutput(container, result) {
          container.innerHTML = "";
          const diff = result && result.diff;
          if (!diff || diff.empty) {
            const empty = document.createElement("div");
            empty.className = "diff-empty";
            empty.textContent = "在上方左右两侧分别粘贴两份文本开始对比";
            container.appendChild(empty);
            return;
          }

          const summary = document.createElement("div");
          summary.className = "diff-summary";
          if (diff.identical) {
            summary.textContent = "两边文本完全一致 ✓";
          } else {
            const added = document.createElement("span");
            added.className = "diff-count-add";
            added.textContent = `+${diff.stats.added} 行`;
            const removed = document.createElement("span");
            removed.className = "diff-count-del";
            removed.textContent = `-${diff.stats.removed} 行`;
            summary.appendChild(added);
            summary.appendChild(removed);
            if (!diff.onlyDiff && diff.stats.unchanged > 0) {
              const unchanged = document.createElement("span");
              unchanged.textContent = `未变 ${diff.stats.unchanged} 行`;
              summary.appendChild(unchanged);
            }
            if (diff.onlyDiff) {
              const note = document.createElement("span");
              note.textContent = "仅显示差异行";
              summary.appendChild(note);
            }
          }
          container.appendChild(summary);

          const ops = diff.ops || [];
          // 变更块内把删除行与新增行按顺序两两配对，做行内词级高亮
          const wordHighlights = new Map();
          let index = 0;
          while (index < ops.length) {
            if (ops[index].type === "equal") {
              index += 1;
              continue;
            }
            let end = index;
            while (end < ops.length && ops[end].type !== "equal") {
              end += 1;
            }
            const deleteIndexes = [];
            const insertIndexes = [];
            for (let k = index; k < end; k += 1) {
              if (ops[k].type === "delete") {
                deleteIndexes.push(k);
              } else {
                insertIndexes.push(k);
              }
            }
            const pairCount = Math.min(deleteIndexes.length, insertIndexes.length);
            for (let p = 0; p < pairCount; p += 1) {
              const words = ToolsCore.diffWords(ops[deleteIndexes[p]].line, ops[insertIndexes[p]].line);
              wordHighlights.set(deleteIndexes[p], words.old);
              wordHighlights.set(insertIndexes[p], words.new);
            }
            index = end;
          }

          ops.forEach((op, opIndex) => {
            const row = document.createElement("div");
            row.className =
              "diff-line" + (op.type === "insert" ? " add" : op.type === "delete" ? " del" : "");
            const oldNo = document.createElement("span");
            oldNo.className = "diff-lineno";
            oldNo.textContent = op.oldNo === undefined ? "" : String(op.oldNo);
            const newNo = document.createElement("span");
            newNo.className = "diff-lineno";
            newNo.textContent = op.newNo === undefined ? "" : String(op.newNo);
            const sign = document.createElement("span");
            sign.className = "diff-sign";
            sign.textContent = op.type === "insert" ? "+" : op.type === "delete" ? "-" : " ";
            const text = document.createElement("span");
            text.className = "diff-text";
            const parts = wordHighlights.get(opIndex);
            if (parts) {
              for (const part of parts) {
                const span = document.createElement("span");
                if (part.changed) {
                  span.className = "diff-word changed";
                }
                span.textContent = part.text;
                text.appendChild(span);
              }
            } else {
              text.textContent = op.line;
            }
            row.appendChild(oldNo);
            row.appendChild(newNo);
            row.appendChild(sign);
            row.appendChild(text);
            container.appendChild(row);
          });
        }
      };
    }
  });
})();
