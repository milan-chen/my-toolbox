// 核心转换逻辑单测：用 node --test tests/core.test.js 运行。
// 期望值按 huatools.com/my-split/ 的实际 JS 行为逐条推导，修改 core.js 时先跑这里。
const test = require("node:test");
const assert = require("node:assert/strict");

require("../src/core.js");
const SplitCore = globalThis.SplitCore;

test("parseSeparator 只把字面 \\t 转成 Tab，按字面量支持多字符与正则元字符", () => {
  assert.equal(SplitCore.parseSeparator("\\t"), "\t");
  assert.equal(SplitCore.parseSeparator(","), ",");
  assert.equal(SplitCore.parseSeparator("||"), "||");
  assert.equal(SplitCore.parseSeparator("|"), "|");
  assert.equal(SplitCore.parseSeparator(""), "");
});

test("默认选项：去分隔符 + 去空行，去前后空格关闭", () => {
  const res = SplitCore.splitBySeparator("aa,bb,cc", ",", {});
  assert.equal(res.ok, true);
  assert.equal(res.output, "aa\nbb\ncc");
});

test("不勾选去分隔符：分隔符后添加换行并保留分隔符", () => {
  const res = SplitCore.splitBySeparator("aa,bb,cc", ",", { removeSeparator: false });
  assert.equal(res.output, "aa,\nbb,\ncc");
});

test("去空行会折叠连续空行，并 trim 首尾空白（与站点实现一致）", () => {
  // 注意：只含空格的行不算空行；不去前后空格时 " " 会原样保留（与原站点一致）
  const res = SplitCore.splitBySeparator("a,,b, ,c", ",", {});
  assert.equal(res.output, "a\nb\n \nc");

  // 去空行实现里的整体 trim 只去掉最开头/最末尾空白，不 trim 每一行内部
  const edge = SplitCore.splitBySeparator(" a , b ", ",", {});
  assert.equal(edge.output, "a \n b");
});

test("去前后空格逐行 trim", () => {
  const res = SplitCore.splitBySeparator(" a , b , c ", ",", { removeEmptyLines: false, trimLines: true });
  assert.equal(res.output, "a\nb\nc");
});

test("空分隔符返回错误且结果保持原输入", () => {
  const res = SplitCore.splitBySeparator("a,b", "", {});
  assert.equal(res.ok, false);
  assert.equal(res.error, "EMPTY_SEPARATOR");
  assert.equal(res.output, "a,b");
});

test("空白输入输出为空", () => {
  assert.equal(SplitCore.splitBySeparator("   \n ", ",", {}).output, "");
});

test("Tab 分隔符", () => {
  const res = SplitCore.splitBySeparator("a\tb\tc", "\\t", {});
  assert.equal(res.output, "a\nb\nc");
});

test("多字符分隔符按字面量匹配", () => {
  const res = SplitCore.splitBySeparator("a||b||c", "||", {});
  assert.equal(res.output, "a\nb\nc");
});

test("正则元字符分隔符按字面量匹配", () => {
  assert.equal(SplitCore.splitBySeparator("a|b|c", "|", {}).output, "a\nb\nc");
  assert.equal(SplitCore.splitBySeparator("a.b.c", ".", {}).output, "a\nb\nc");
});

test("CRLF / CR 输入先归一化为 LF", () => {
  assert.equal(SplitCore.splitBySeparator("a,b\r\nc", ",", {}).output, "a\nb\nc");
  assert.equal(SplitCore.splitBySeparator("a,b\rc", ",", {}).output, "a\nb\nc");
});

test("换行转分隔符：先 trim 再替换换行", () => {
  assert.equal(SplitCore.newlineToSeparator("a\nb\nc", ","), "a,b,c");
  assert.equal(SplitCore.newlineToSeparator("  a\nb\n", ","), "a,b");
});

test("行尾加分隔符：每行末尾追加，最后一行也追加", () => {
  assert.equal(SplitCore.addSeparatorToLineEnd("a\nb", ","), "a,\nb,");
});

test("行首加分隔符：每行开头添加，第一行也添加", () => {
  assert.equal(SplitCore.addSeparatorToLineStart("a\nb", ","), ",a\n,b");
});

test("合一行：直接删除所有换行", () => {
  assert.equal(SplitCore.joinLines("a\nb\nc"), "abc");
});

test("countStats 统计行数与字符数", () => {
  assert.deepEqual(SplitCore.countStats(""), { lines: 0, chars: 0 });
  assert.deepEqual(SplitCore.countStats("a\nb"), { lines: 2, chars: 3 });
});

test("单引号分隔符", () => {
  assert.equal(SplitCore.splitBySeparator("a'b'c", "'", {}).output, "a\nb\nc");
  assert.equal(SplitCore.splitBySeparator("'a';'b'", "'", { removeSeparator: false }).output, "'\na'\n;'\nb'");
});
