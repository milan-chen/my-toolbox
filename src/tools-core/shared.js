/*
 * 工具箱纯逻辑公共部分（Chrome 扩展 / 单测共用）。
 * 约束：纯 JS、无依赖、不做 I/O；挂在 globalThis.ToolsCore 上，
 * 浏览器用 <script> 加载，Node 测试直接 require 后读 globalThis。
 * 加载前提：必须最先加载，其它 tools-core/*.js 在加载时取用这里的工具函数。
 */
(function (global) {
  "use strict";

  var ToolsCore = global.ToolsCore = global.ToolsCore || {};

  function normalizeNewlines(text) {
    return String(text === undefined || text === null ? "" : text).replace(/\r\n?/g, "\n");
  }

  function parseColumnSeparator(raw) {
    var value = raw === undefined || raw === null ? "\t" : String(raw);
    return value === "\\t" ? "\t" : value;
  }

  ToolsCore.normalizeNewlines = normalizeNewlines;
  ToolsCore.parseColumnSeparator = parseColumnSeparator;
})(typeof globalThis !== "undefined" ? globalThis : this);
