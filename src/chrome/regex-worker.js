/*
 * 正则工具专用 Web Worker：把正则匹配/替换放到独立线程。
 * 主线程在超时（如 800ms）后可 terminate 本 Worker，防止灾难性回溯把整个工具箱卡死。
 */
// 只加载正则纯逻辑：tools-core/regex.js 不依赖 shared.js，Worker 无需拉起其它工具代码
importScripts("tools-core/regex.js");

self.onmessage = function (event) {
  var data = event.data || {};
  try {
    var result = globalThis.ToolsCore.regexProcess(data.text || "", data.options || {});
    self.postMessage({ id: data.id, result: result });
  } catch (err) {
    self.postMessage({
      id: data.id,
      result: {
        ok: false,
        error: "WORKER_ERROR",
        message: err && err.message ? err.message : String(err),
        output: ""
      }
    });
  }
};
