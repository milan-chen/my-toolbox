/*
 * 工具：分隔符 ↔ 换行（原 my-split 的离线实现）。
 * 通过 window.Toolbox.tools 注册；逻辑调用 globalThis.SplitCore。
 */
(function () {
  "use strict";

  const Core = globalThis.SplitCore;
  const Toolbox = (globalThis.Toolbox = globalThis.Toolbox || { tools: [] });

  const DEFAULT_STATE = {
    separator: ",",
    removeSep: true,
    removeEmpty: true,
    trimLines: false
  };

  const CONTROLS_HTML = `
    <div class="toolbar">
      <label class="chk" title="勾选时分隔符转为换行，未勾选则在分隔符后添加换行">
        <input type="checkbox" id="removeSep"> 去分隔符
      </label>
      <label class="chk" title="分隔结果去除空行">
        <input type="checkbox" id="removeEmpty"> 去空行
      </label>
      <label class="chk" title="分隔结果去除每行前后空格">
        <input type="checkbox" id="trimLines"> 去前后空格
      </label>
      <span class="sep-label">分隔符</span>
      <input id="separator" class="sep-input" type="text" maxlength="8" spellcheck="false" autocomplete="off" aria-label="分隔符" title="输入分隔符；\\t 表示 Tab">
      <div class="sep-presets" role="group" aria-label="常用分隔符">
        <button type="button" data-sep="," title="英文逗号">,</button>
        <button type="button" data-sep="，" title="中文逗号">，</button>
        <button type="button" data-sep="\\t" title="Tab（\\t）">\\t</button>
        <button type="button" data-sep="'" title="单引号">'</button>
        <button type="button" data-sep=";" title="分号">;</button>
        <button type="button" data-sep="|" title="竖线">|</button>
        <button type="button" data-sep="、" title="顿号">、</button>
      </div>
    </div>
    <div class="toolbar tool-actions">
      <span class="action-label">对结果：</span>
      <button id="toSep" class="btn btn-sm" type="button" title="把结果中的换行替换为分隔符">换行转分隔符</button>
      <button id="lineEnd" class="btn btn-sm" type="button" title="每行行尾添加分隔符">行尾加分隔符</button>
      <button id="lineStart" class="btn btn-sm" type="button" title="每行行首添加分隔符">行首加分隔符</button>
      <button id="joinOne" class="btn btn-sm" type="button" title="删除所有换行，把多行合并为一行">合一行</button>
    </div>
  `;

  Toolbox.tools.push({
    id: "split",
    label: "分隔符",
    group: "文本处理",
    desc: "自定义分隔符与换行互转",
    // icon 是侧边栏导航用的内联 SVG（写死在源码里，非用户输入）
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v16" stroke-dasharray="2 3"/><path d="M5 8h4M5 12h4M5 16h4"/><path d="M15 8h4M15 12h4M15 16h4"/></svg>',
    defaultState: DEFAULT_STATE,
    exportFile: { crlf: true },
    example: {
      state: { separator: ",", removeSep: true, removeEmpty: true, trimLines: false },
      input: "1001,张三,28\n1002,李四,35\n1003,王五,42"
    },
    placeholders: {
      input: "aa,bb,cc\n也可以把文本文件拖到这里",
      output: "aa\nbb\ncc"
    },
    mount(container, shell, initialState) {
      container.innerHTML = CONTROLS_HTML;
      const $ = (selector) => container.querySelector(selector);
      const els = {
        removeSep: $("#removeSep"),
        removeEmpty: $("#removeEmpty"),
        trimLines: $("#trimLines"),
        separator: $("#separator"),
        toSep: $("#toSep"),
        lineEnd: $("#lineEnd"),
        lineStart: $("#lineStart"),
        joinOne: $("#joinOne"),
        presets: Array.from(container.querySelectorAll(".sep-presets button"))
      };

      const state = Object.assign({}, DEFAULT_STATE, initialState || {});
      els.removeSep.checked = state.removeSep !== false;
      els.removeEmpty.checked = state.removeEmpty !== false;
      els.trimLines.checked = state.trimLines === true;
      els.separator.value = typeof state.separator === "string" ? state.separator : DEFAULT_STATE.separator;

      function readState() {
        return {
          separator: els.separator.value,
          removeSep: els.removeSep.checked,
          removeEmpty: els.removeEmpty.checked,
          trimLines: els.trimLines.checked
        };
      }

      function highlightPreset() {
        const current = els.separator.value;
        for (const button of els.presets) {
          button.classList.toggle("active", button.dataset.sep === current);
        }
      }

      function onOptionChange() {
        highlightPreset();
        shell.saveToolState();
        shell.recompute();
      }

      for (const checkbox of [els.removeSep, els.removeEmpty, els.trimLines]) {
        checkbox.addEventListener("change", onOptionChange);
      }
      els.separator.addEventListener("input", onOptionChange);
      for (const button of els.presets) {
        button.addEventListener("click", () => {
          els.separator.value = button.dataset.sep;
          onOptionChange();
        });
      }

      function transform(transformFn, successMessage) {
        const output = shell.getOutput();
        if (!output.trim()) {
          shell.toast("暂无数据");
          return;
        }
        if (!els.separator.value) {
          shell.setHint("请输入分隔符");
          shell.toast("请输入分隔符");
          els.separator.focus();
          return;
        }
        shell.setOutput(transformFn(output, els.separator.value));
        shell.setHint("");
        shell.updateStats();
        shell.toast(successMessage);
      }

      els.toSep.addEventListener("click", () =>
        transform((output, separator) => Core.newlineToSeparator(output, separator), "已换行转分隔符")
      );
      els.lineEnd.addEventListener("click", () =>
        transform((output, separator) => Core.addSeparatorToLineEnd(output, separator), "已行尾加分隔符")
      );
      els.lineStart.addEventListener("click", () =>
        transform((output, separator) => Core.addSeparatorToLineStart(output, separator), "已行首加分隔符")
      );
      els.joinOne.addEventListener("click", () =>
        transform((output) => Core.joinLines(output), "已合一行")
      );

      highlightPreset();

      return {
        getState: readState,
        compute(input) {
          if (!input.trim()) {
            return { output: "", hint: "" };
          }
          const current = readState();
          if (!current.separator) {
            return { output: input, hint: "请输入分隔符" };
          }
          const result = Core.splitBySeparator(input, current.separator, {
            removeSeparator: current.removeSep,
            removeEmptyLines: current.removeEmpty,
            trimLines: current.trimLines
          });
          if (!result.ok) {
            return { output: input, hint: "请输入分隔符" };
          }
          return { output: result.output, hint: "" };
        }
      };
    }
  });
})();
