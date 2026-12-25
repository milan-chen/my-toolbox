// SQL IN / 排序去重 / 正则 / 编码时间 / JSON / 模板 / diff 纯逻辑单测。
const test = require("node:test");
const assert = require("node:assert/strict");

// 加载顺序与 app.html 保持一致：shared.js 必须最先（其它文件加载时取用其公共函数）
for (const name of ["shared", "sql-in", "sort", "regex", "encode-time", "json", "template", "diff"]) {
  require(`../src/tools-core/${name}.js`);
}
const ToolsCore = globalThis.ToolsCore;

test("SQL IN：默认单引号列表 + 去重 + 去首尾空格", () => {
  const res = ToolsCore.sqlIn(" a \nb\n a \nc\n", { mode: "list", quote: "single" });
  assert.equal(res.ok, true);
  assert.equal(res.output, "'a', 'b', 'c'");
});

test("SQL IN：保留重复项", () => {
  const res = ToolsCore.sqlIn("a\na\nb", { mode: "list", dedupe: false });
  assert.equal(res.output, "'a', 'a', 'b'");
});

test("SQL IN：括号模式", () => {
  const res = ToolsCore.sqlIn("a\nb\nc", { mode: "in" });
  assert.equal(res.output, "('a', 'b', 'c')");
});

test("SQL IN：双引号并转义内部双引号", () => {
  const res = ToolsCore.sqlIn('a"b\nc', { mode: "list", quote: "double" });
  assert.equal(res.output, '"a""b", "c"');
});

test("SQL IN：单引号转义内部单引号", () => {
  const res = ToolsCore.sqlIn("O'Reilly\nTom", { mode: "list" });
  assert.equal(res.output, "'O''Reilly', 'Tom'");
});

test("SQL IN：不引用（数字）", () => {
  const res = ToolsCore.sqlIn("1\n2\n2\n", { mode: "list", quote: "none" });
  assert.equal(res.output, "1, 2");
});

test("SQL IN：元组模式按 Tab 拆列，可加末尾分号", () => {
  const res = ToolsCore.sqlIn("1\talice\n2\tbob", {
    mode: "tuple",
    columnSeparator: "\\t",
    trailingSemicolon: true
  });
  assert.equal(res.output, "('1', 'alice'),\n('2', 'bob');");
});

test("SQL IN：元组模式按逗号拆列", () => {
  const res = ToolsCore.sqlIn("1,alice\n2,bob", { mode: "tuple", columnSeparator: "," });
  assert.equal(res.output, "('1', 'alice'),\n('2', 'bob')");
});

test("SQL IN：空单元格转 NULL / 空字符串", () => {
  const withNull = ToolsCore.sqlIn("1\t\n2\tbob", {
    mode: "tuple",
    nullIfEmpty: true,
    skipEmptyLines: false
  });
  assert.equal(withNull.output, "('1', NULL),\n('2', 'bob')");

  const withoutNull = ToolsCore.sqlIn("1\t\n2\tbob", {
    mode: "tuple",
    nullIfEmpty: false,
    skipEmptyLines: false
  });
  assert.equal(withoutNull.output, "('1', ''),\n('2', 'bob')");
});

test("SQL IN：不跳过空行时空行输出空字符串", () => {
  const res = ToolsCore.sqlIn("a\n\nb", { mode: "list", skipEmptyLines: false });
  assert.equal(res.output, "'a', '', 'b'");
});

test("SQL IN：空白输入返回空结果，CRLF 归一化", () => {
  assert.equal(ToolsCore.sqlIn("   \n", {}).output, "");
  assert.equal(ToolsCore.sqlIn("a\r\nb", {}).output, "'a', 'b'");
});

test("排序去重：清洗 + 去重 + 保持顺序", () => {
  const res = ToolsCore.sortLines(" b \n a \n a \n\n c ", {
    dedupe: true,
    trimLines: true,
    removeEmptyLines: true
  });
  assert.equal(res.output, "b\na\nc");
});

test("排序去重：自然升序（数字按数值比较）", () => {
  const res = ToolsCore.sortLines("item10\nitem2\nitem1", { sortMode: "asc", removeEmptyLines: false });
  assert.equal(res.output, "item1\nitem2\nitem10");
});

test("排序去重：降序", () => {
  const res = ToolsCore.sortLines("b\nc\na", { sortMode: "desc", removeEmptyLines: false });
  assert.equal(res.output, "c\nb\na");
});

test("排序去重：按长度升序/降序", () => {
  assert.equal(
    ToolsCore.sortLines("ccc\na\nbb", { sortMode: "lengthAsc", removeEmptyLines: false }).output,
    "a\nbb\nccc"
  );
  assert.equal(
    ToolsCore.sortLines("ccc\na\nbb", { sortMode: "lengthDesc", removeEmptyLines: false }).output,
    "ccc\nbb\na"
  );
});

test("排序去重：反转原顺序", () => {
  assert.equal(
    ToolsCore.sortLines("a\nb\nc", { sortMode: "reverse", removeEmptyLines: false }).output,
    "c\nb\na"
  );
});

test("排序去重：去重忽略大小写", () => {
  const res = ToolsCore.sortLines("A\na\nB", { dedupe: true, dedupeIgnoreCase: true });
  assert.equal(res.output, "A\nB");
});

test("排序去重：行号 + 前后缀", () => {
  const res = ToolsCore.sortLines("a\nb", {
    removeEmptyLines: false,
    addLineNumber: true,
    prefix: ">",
    suffix: "<"
  });
  assert.equal(res.output, "1. >a<\n2. >b<");
});

test("排序去重：关闭 trim 时保留缩进", () => {
  const res = ToolsCore.sortLines("  a\nb ", { trimLines: false, removeEmptyLines: false });
  assert.equal(res.output, "  a\nb ");
});

test("排序去重：空白输入返回空", () => {
  assert.equal(ToolsCore.sortLines("  \n ", {}).output, "");
});

/* ---------------- 正则提取 / 替换 ---------------- */

test("正则提取：全局数字", () => {
  const res = ToolsCore.regexProcess("a12 b34 c56", { mode: "extract", pattern: "\\d+", flags: "g" });
  assert.equal(res.ok, true);
  assert.equal(res.output, "12\n34\n56");
  assert.equal(res.count, 3);
});

test("正则提取：提取分组 + 去重 + 自定义连接符", () => {
  const res = ToolsCore.regexProcess("id=12 id=34 id=12", {
    mode: "extract",
    pattern: "id=(\\d+)",
    flags: "g",
    group: 1,
    dedupe: true,
    joinSeparator: ", "
  });
  assert.equal(res.output, "12, 34");
});

test("正则提取：没有 g 只取第一个；i/m 标志生效", () => {
  const once = ToolsCore.regexProcess("abc ABC", { mode: "extract", pattern: "[a-z]+", flags: "gi" });
  assert.equal(once.output, "abc\nABC");
  const first = ToolsCore.regexProcess("abc ABC", { mode: "extract", pattern: "[a-z]+", flags: "i" });
  assert.equal(first.output, "abc");
  const multiline = ToolsCore.regexProcess("a1\nb2", { mode: "extract", pattern: "^b\\d$", flags: "m" });
  assert.equal(multiline.output, "b2");
});

test("正则提取：零宽匹配不会死循环", () => {
  const res = ToolsCore.regexProcess("ab", { mode: "extract", pattern: "x*", flags: "g", joinSeparator: "|" });
  assert.equal(res.ok, true);
  assert.equal(res.count, 3);
});

test("正则替换：支持 $1 $2，无 g 只替换一次", () => {
  assert.equal(
    ToolsCore.regexProcess("a=1 b=2", { mode: "replace", pattern: "(\\w+)=(\\d+)", flags: "g", replacement: "$2:$1" }).output,
    "1:a 2:b"
  );
  assert.equal(
    ToolsCore.regexProcess("a=1 b=2", { mode: "replace", pattern: "(\\w+)=(\\d+)", flags: "", replacement: "$2:$1" }).output,
    "1:a b=2"
  );
});

test("正则：空 pattern / 非法正则返回错误", () => {
  assert.equal(ToolsCore.regexProcess("abc", { mode: "extract", pattern: "" }).error, "EMPTY_PATTERN");
  const bad = ToolsCore.regexProcess("abc", { mode: "extract", pattern: "(", flags: "g" });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "INVALID_REGEX");
  assert.ok(bad.message.length > 0);
});

test("正则：非法标志被忽略，空白输入返回空", () => {
  assert.equal(ToolsCore.regexProcess("abc", { mode: "extract", pattern: "a", flags: "gx" }).output, "a");
  assert.equal(ToolsCore.regexProcess("   ", { mode: "extract", pattern: "" }).output, "");
});

/* ---------------- 编码 / 时间 ---------------- */

test("URL 编码/解码：参数值与整个 URL 两种范围", () => {
  assert.equal(ToolsCore.encodeTime("你好 a&b", { mode: "url-encode" }).output, "%E4%BD%A0%E5%A5%BD%20a%26b");
  assert.equal(
    ToolsCore.encodeTime("https://a.com/a b?x=1", { mode: "url-encode", urlScope: "uri" }).output,
    "https://a.com/a%20b?x=1"
  );
  assert.equal(
    ToolsCore.encodeTime("  %E4%BD%A0%E5%A5%BD%20a%26b  ", { mode: "url-decode" }).output,
    "你好 a&b"
  );
  assert.equal(ToolsCore.encodeTime("%E4%BD", { mode: "url-decode" }).error, "INVALID_URL_ENCODING");
});

test("Base64 编码/解码（UTF-8、URL 安全、自动补 padding）", () => {
  assert.equal(ToolsCore.encodeTime("你好", { mode: "base64-encode" }).output, "5L2g5aW9");
  assert.equal(ToolsCore.encodeTime("5L2g5aW9", { mode: "base64-decode" }).output, "你好");
  assert.equal(ToolsCore.encodeTime(">>>???", { mode: "base64-encode" }).output, "Pj4+Pz8/");
  assert.equal(
    ToolsCore.encodeTime(">>>???", { mode: "base64-encode", base64UrlSafe: true }).output,
    "Pj4-Pz8_"
  );
  assert.equal(ToolsCore.encodeTime("Pj4-Pz8_", { mode: "base64-decode" }).output, ">>>???");
  assert.equal(ToolsCore.encodeTime("5L2g5aW9\n", { mode: "base64-decode" }).output, "你好");
  assert.equal(ToolsCore.encodeTime("not base64!", { mode: "base64-decode" }).error, "INVALID_BASE64");
});

test("Unicode 转义/反转义（含代理对）", () => {
  const escaped = ToolsCore.encodeTime("中文a😀", { mode: "unicode-escape" }).output;
  assert.equal(escaped, "\\u4E2D\\u6587a\\uD83D\\uDE00");
  assert.equal(ToolsCore.encodeTime(escaped, { mode: "unicode-unescape" }).output, "中文a😀");
});

test("时间戳转日期：秒/毫秒自动识别、时区、毫秒显示", () => {
  assert.equal(
    ToolsCore.encodeTime("1700000000000", { mode: "ts-to-date", timeZone: "Asia/Shanghai" }).output,
    "2023-11-15 06:13:20"
  );
  assert.equal(
    ToolsCore.encodeTime("1700000000", { mode: "ts-to-date", timeZone: "Asia/Shanghai" }).output,
    "2023-11-15 06:13:20"
  );
  assert.equal(
    ToolsCore.encodeTime("1700000000", { mode: "ts-to-date", timeZone: "Asia/Shanghai", timestampUnit: "seconds" }).output,
    "2023-11-15 06:13:20"
  );
  assert.equal(
    ToolsCore.encodeTime("1700000000123", { mode: "ts-to-date", timeZone: "UTC", showMillis: true }).output,
    "2023-11-14 22:13:20.123"
  );
  assert.equal(
    ToolsCore.encodeTime("1700000000\n1700000001", { mode: "ts-to-date", timeZone: "UTC" }).output,
    "2023-11-14 22:13:20\n2023-11-14 22:13:21"
  );
  const bad = ToolsCore.encodeTime("abc", { mode: "ts-to-date", timeZone: "UTC" });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "INVALID_TIMESTAMP");
});

test("日期转时间戳：时区、毫秒/秒、ISO、非法日期", () => {
  assert.equal(
    ToolsCore.encodeTime("2023-11-15 06:13:20", { mode: "date-to-ts", timeZone: "Asia/Shanghai" }).output,
    "1700000000000"
  );
  assert.equal(
    ToolsCore.encodeTime("2023-11-15 06:13:20", { mode: "date-to-ts", timeZone: "Asia/Shanghai", outputUnit: "seconds" }).output,
    "1700000000"
  );
  assert.equal(
    ToolsCore.encodeTime("2023-11-15", { mode: "date-to-ts", timeZone: "Asia/Shanghai" }).output,
    "1699977600000"
  );
  assert.equal(
    ToolsCore.encodeTime("2023-11-14T22:13:20Z", { mode: "date-to-ts", timeZone: "Asia/Shanghai" }).output,
    "1700000000000"
  );
  const bad = ToolsCore.encodeTime("2026-02-31", { mode: "date-to-ts", timeZone: "Asia/Shanghai" });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "INVALID_DATE");
});

/* ---------------- JSON 工具 ---------------- */

test("JSON 格式化：缩进 + 递归排序键", () => {
  const res = ToolsCore.jsonTool('{"b":1,"a":[1,2]}', { mode: "format", indent: "2", sortKeys: true });
  assert.equal(res.ok, true);
  assert.equal(res.output, '{\n  "a": [\n    1,\n    2\n  ],\n  "b": 1\n}');
  assert.equal(ToolsCore.jsonTool('{"a":1}', { mode: "format", indent: "4" }).output, '{\n    "a": 1\n}');
  assert.equal(ToolsCore.jsonTool('{"a":1}', { mode: "format", indent: "tab" }).output, '{\n\t"a": 1\n}');
});

test("JSON 压缩", () => {
  assert.equal(
    ToolsCore.jsonTool('{\n  "a": 1,\n  "b": [1, 2]\n}', { mode: "minify" }).output,
    '{"a":1,"b":[1,2]}'
  );
});

test("JSON 校验：合法类型描述", () => {
  assert.equal(ToolsCore.jsonTool('{"a":1,"b":2}', { mode: "validate" }).output, "JSON 合法 · 对象 · 2 个键");
  assert.equal(ToolsCore.jsonTool("[1,2,3]", { mode: "validate" }).output, "JSON 合法 · 数组 · 3 项");
  assert.equal(ToolsCore.jsonTool('"hi"', { mode: "validate" }).output, "JSON 合法 · 字符串");
  assert.equal(ToolsCore.jsonTool("null", { mode: "validate" }).output, "JSON 合法 · null");
});

test("JSON 校验：非法 JSON 返回错误信息", () => {
  const res = ToolsCore.jsonTool('{"a":}', { mode: "format" });
  assert.equal(res.ok, false);
  assert.equal(res.error, "INVALID_JSON");
  assert.ok(res.message.length > 0);
  assert.equal(ToolsCore.jsonTool("   ", { mode: "format" }).output, "");
});

test("JSONL → JSON 数组（跳过空行，报错带行号）", () => {
  const res = ToolsCore.jsonTool('{"a":1}\n\n{"a":2}\n', { mode: "jsonl-to-array", indent: "2" });
  assert.equal(res.ok, true);
  assert.deepEqual(JSON.parse(res.output), [{ a: 1 }, { a: 2 }]);
  const bad = ToolsCore.jsonTool('{"a":1}\n{bad}', { mode: "jsonl-to-array" });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "INVALID_JSONL");
  assert.equal(bad.line, 2);
});

test("JSON 数组 → JSONL（非数组报错）", () => {
  assert.equal(
    ToolsCore.jsonTool('[{"a":1},{"b":2}]', { mode: "array-to-jsonl" }).output,
    '{"a":1}\n{"b":2}'
  );
  assert.equal(ToolsCore.jsonTool('{"a":1}', { mode: "array-to-jsonl" }).error, "NOT_ARRAY");
});

test("JSON 转义 / 反转义（含引号、换行、中文；可选不带外层引号）", () => {
  const escaped = ToolsCore.jsonTool('a"b\n你好', { mode: "escape" });
  assert.equal(escaped.output, '"a\\"b\\n你好"');
  assert.equal(ToolsCore.jsonTool('a"b\n你好', { mode: "escape", wrapQuotes: false }).output, 'a\\"b\\n你好');
  assert.equal(ToolsCore.jsonTool(escaped.output, { mode: "unescape" }).output, 'a"b\n你好');
  assert.equal(ToolsCore.jsonTool("hello\\nworld", { mode: "unescape" }).output, "hello\nworld");
  assert.equal(ToolsCore.jsonTool('"abc', { mode: "unescape" }).error, "INVALID_JSON_STRING");
});

test("JSON 提取 key：递归找所有层级、支持 JSONL、可去重", () => {
  const input = '{"data":{"items":[{"id":1,"name":"a"},{"id":2,"name":"b"}],"id":3}}';
  const res = ToolsCore.jsonTool(input, { mode: "extract-key", key: "id" });
  assert.equal(res.output, "1\n2\n3");
  assert.equal(res.count, 3);

  const jsonl = '{"traceId":"t1"}\n{"traceId":"t1","x":1}\n{"traceId":"t2"}';
  assert.equal(
    ToolsCore.jsonTool(jsonl, { mode: "extract-key", key: "traceId", dedupe: true }).output,
    "t1\nt2"
  );
  assert.equal(ToolsCore.jsonTool('{"a":1}', { mode: "extract-key", key: "missing" }).count, 0);
  assert.equal(ToolsCore.jsonTool('{"a":1}', { mode: "extract-key", key: "  " }).error, "EMPTY_KEY");
  const bad = ToolsCore.jsonTool('{"id":1}\n{bad}', { mode: "extract-key", key: "id" });
  assert.equal(bad.ok, false);
  assert.equal(bad.line, 2);
});

/* ---------------- 批量模板生成 ---------------- */

test("模板生成：按列号 {0} {1} 生成 SQL，跳过表头", () => {
  const input = "order_no\tamount\tstatus\nA001\t100\tPAID\nA002\t200\tREFUND";
  const res = ToolsCore.renderTemplate(input, {
    delimiter: "\\t",
    hasHeader: true,
    template: "UPDATE t_order SET status='{2}' WHERE order_no='{0}' AND amount={1};"
  });
  assert.equal(res.ok, true);
  assert.equal(res.rows, 2);
  assert.equal(
    res.output,
    "UPDATE t_order SET status='PAID' WHERE order_no='A001' AND amount=100;\n" +
      "UPDATE t_order SET status='REFUND' WHERE order_no='A002' AND amount=200;"
  );
});

test("模板生成：按表头 ${列名} 引用", () => {
  const input = "name\tage\n张三\t18\n李四\t20";
  const res = ToolsCore.renderTemplate(input, {
    template: "INSERT INTO t_user(name, age) VALUES ('${name}', ${age});"
  });
  assert.equal(res.ok, true);
  assert.equal(
    res.output,
    "INSERT INTO t_user(name, age) VALUES ('张三', 18);\nINSERT INTO t_user(name, age) VALUES ('李四', 20);"
  );
});

test("模板生成：逗号 CSV + 双引号包裹单元格", () => {
  const input = 'a,"b,c",d\n1,"hello, world",3';
  const res = ToolsCore.renderTemplate(input, { delimiter: ",", hasHeader: true, template: "{0}|{1}|{2}" });
  assert.equal(res.output, "1|hello, world|3");
});

test("模板生成：空值写 NULL / 保留空字符串", () => {
  const input = "a\tb\n1\t\n2\tx";
  assert.equal(
    ToolsCore.renderTemplate(input, { template: "{0}:{1}", emptyAsNull: true }).output,
    "1:NULL\n2:x"
  );
  assert.equal(
    ToolsCore.renderTemplate(input, { template: "{0}:{1}", emptyAsNull: false }).output,
    "1:\n2:x"
  );
});

test("模板生成：去单元格空格、跳过空行、结果间空行", () => {
  const input = " a \t b \n\n 1 \t 2 \n";
  const res = ToolsCore.renderTemplate(input, {
    hasHeader: false,
    trimCells: true,
    skipEmptyRows: true,
    blankLineBetween: true,
    template: "{0}-{1}"
  });
  assert.equal(res.rows, 2);
  assert.equal(res.output, "a-b\n\n1-2");
});

test("模板生成：多行模板与末尾换行处理", () => {
  const res = ToolsCore.renderTemplate("x\ny", {
    hasHeader: false,
    template: "BEGIN;\n  {0};\nEND;\n\n"
  });
  assert.equal(res.output, "BEGIN;\n  x;\nEND;\nBEGIN;\n  y;\nEND;");
});

test("模板生成：列越界 / 缺表头 / 缺列名报错", () => {
  const tooFew = ToolsCore.renderTemplate("a\tb\tc\n1\t2", { template: "{2}" });
  assert.equal(tooFew.ok, false);
  assert.equal(tooFew.error, "TEMPLATE_ERROR");
  assert.ok(tooFew.message.includes("第 1 条数据按「Tab」只分出 2 列"));

  const missingCol = ToolsCore.renderTemplate("a\tb\n1\t2", { template: "${zzz}" });
  assert.equal(missingCol.ok, false);
  assert.ok(missingCol.message.includes('表头里没有列 "zzz"'));

  const noHeader = ToolsCore.renderTemplate("1\t2", { hasHeader: false, template: "${a}" });
  assert.equal(noHeader.ok, false);
  assert.ok(noHeader.message.includes("没有启用表头"));
});

test("模板生成：空模板报错、空输入返回 0 行", () => {
  assert.equal(ToolsCore.renderTemplate("a\n1", { template: "   " }).error, "EMPTY_TEMPLATE");
  const empty = ToolsCore.renderTemplate("   ", { template: "{0}" });
  assert.equal(empty.ok, true);
  assert.equal(empty.rows, 0);
  // 只有表头没有数据行
  const headerOnly = ToolsCore.renderTemplate("a\tb\n", { template: "{0}", hasHeader: true });
  assert.equal(headerOnly.ok, true);
  assert.equal(headerOnly.rows, 0);
});

/* ---------------- 文本对比 ---------------- */

test("文本对比：完全相同", () => {
  const res = ToolsCore.diffText("a\nb\nc\n", "a\nb\nc", {});
  assert.equal(res.ok, true);
  assert.equal(res.output, "");
  assert.equal(res.diff.identical, true);
  assert.deepEqual(res.diff.stats, { added: 0, removed: 0, unchanged: 3 });
});

test("文本对比：单行替换输出统一格式", () => {
  const res = ToolsCore.diffText("a\nb\nc", "a\nB\nc", {});
  assert.equal(res.output, "--- 旧文本\n+++ 新文本\n  a\n- b\n+ B\n  c");
  assert.deepEqual(res.diff.stats, { added: 1, removed: 1, unchanged: 2 });
  assert.equal(res.diff.identical, false);
});

test("文本对比：只显示差异行", () => {
  const res = ToolsCore.diffText("a\nb\nc", "a\nB\nc", { onlyDiff: true });
  assert.equal(res.output, "--- 旧文本\n+++ 新文本\n- b\n+ B");
  assert.equal(res.diff.ops.length, 2);
});

test("文本对比：新增 / 删除行", () => {
  const added = ToolsCore.diffText("a", "a\nb\nc", {});
  assert.equal(added.output, "--- 旧文本\n+++ 新文本\n  a\n+ b\n+ c");
  assert.deepEqual(added.diff.stats, { added: 2, removed: 0, unchanged: 1 });

  const removed = ToolsCore.diffText("a\nb\nc", "a", {});
  assert.equal(removed.output, "--- 旧文本\n+++ 新文本\n  a\n- b\n- c");
  assert.deepEqual(removed.diff.stats, { added: 0, removed: 2, unchanged: 1 });
});

test("文本对比：忽略首尾空格 / 忽略大小写 / 忽略空行", () => {
  assert.equal(ToolsCore.diffText("a\n  b  ", "a\nb", { ignoreWhitespace: true }).diff.identical, true);
  assert.equal(ToolsCore.diffText("ABC", "abc", { ignoreCase: true }).diff.identical, true);
  assert.equal(ToolsCore.diffText("ABC", "abc", {}).diff.identical, false);
  assert.equal(ToolsCore.diffText("a\n\nb", "a\nb", { ignoreEmptyLines: true }).diff.identical, true);
});

test("文本对比：空输入与单边为空", () => {
  const bothEmpty = ToolsCore.diffText("", "", {});
  assert.equal(bothEmpty.diff.empty, true);
  assert.equal(bothEmpty.output, "");

  const oneEmpty = ToolsCore.diffText("", "x", {});
  assert.equal(oneEmpty.diff.empty, false);
  assert.equal(oneEmpty.output, "--- 旧文本\n+++ 新文本\n+ x");
});

test("文本对比：大文本走兜底路径不爆内存", () => {
  const linesA = [];
  const linesB = [];
  for (let i = 0; i < 2100; i += 1) {
    linesA.push("A" + i);
    linesB.push("B" + i);
  }
  const res = ToolsCore.diffText(linesA.join("\n"), linesB.join("\n"), {});
  assert.equal(res.ok, true);
  assert.deepEqual(res.diff.stats, { added: 2100, removed: 2100, unchanged: 0 });
  assert.equal(res.diff.ops.length, 4200);
  assert.equal(res.diff.ops[0].oldNo, 1);
  assert.equal(res.diff.ops[2099].oldNo, 2100);
  assert.equal(res.diff.ops[2100].newNo, 1);
});

test("文本对比：每行带旧/新行号，onlyDiff 过滤后保留原始行号", () => {
  const res = ToolsCore.diffText("a\nb\nc", "a\nB\nc", {});
  assert.deepEqual(
    res.diff.ops.map((op) => [op.type, op.oldNo, op.newNo]),
    [
      ["equal", 1, 1],
      ["delete", 2, undefined],
      ["insert", undefined, 2],
      ["equal", 3, 3]
    ]
  );

  const only = ToolsCore.diffText("a\nb\nc", "a\nB\nc", { onlyDiff: true });
  assert.equal(only.diff.ops.length, 2);
  assert.equal(only.diff.ops[0].oldNo, 2);
  assert.equal(only.diff.ops[0].newNo, undefined);
  assert.equal(only.diff.ops[1].oldNo, undefined);
  assert.equal(only.diff.ops[1].newNo, 2);
});

test("diffWords：保留公共前后缀，中间段标为 changed", () => {
  const res = ToolsCore.diffWords("abc def ghi", "abc xyz ghi");
  assert.deepEqual(res.old, [
    { text: "abc ", changed: false },
    { text: "def", changed: true },
    { text: " ghi", changed: false }
  ]);
  assert.deepEqual(res.new, [
    { text: "abc ", changed: false },
    { text: "xyz", changed: true },
    { text: " ghi", changed: false }
  ]);
});

test("diffWords：中文按单字 token，相同前缀保留", () => {
  const res = ToolsCore.diffWords("你好世界", "你好朋友");
  assert.deepEqual(res.old, [
    { text: "你好", changed: false },
    { text: "世界", changed: true }
  ]);
  assert.deepEqual(res.new, [
    { text: "你好", changed: false },
    { text: "朋友", changed: true }
  ]);
});

test("diffWords：完全一致时不标 changed；空行也不报错", () => {
  assert.deepEqual(ToolsCore.diffWords("一样", "一样").old, [{ text: "一样", changed: false }]);
  assert.deepEqual(ToolsCore.diffWords("", "abc").old, []);
  assert.deepEqual(ToolsCore.diffWords("", "abc").new, [{ text: "abc", changed: true }]);
});

test("模板生成：自动识别分隔符（Tab / 逗号 / 竖线 / 连续空白）", () => {
  // 逗号 CSV：不指定 delimiter 也能识别
  assert.equal(
    ToolsCore.renderTemplate("id,name\n1,alice\n2,bob", { delimiter: "auto", template: "{0}:{1}" }).output,
    "1:alice\n2:bob"
  );
  // Tab 数据
  assert.equal(
    ToolsCore.renderTemplate("id\tname\n1\talice", { delimiter: "auto", template: "{0}:{1}" }).output,
    "1:alice"
  );
  // 竖线分隔
  assert.equal(
    ToolsCore.renderTemplate("id|name\n1|alice", { delimiter: "auto", template: "{0}:{1}" }).output,
    "1:alice"
  );
  // 连续空白（终端/日志里常见的对齐列）
  assert.equal(
    ToolsCore.renderTemplate(" id   name \n 1    alice ", { delimiter: "auto", template: "{0}:{1}" }).output,
    "1:alice"
  );
  assert.equal(
    ToolsCore.renderTemplate("1   alice\n2   bob", { delimiter: "whitespace", hasHeader: false, template: "{0}:{1}" }).output,
    "1:alice\n2:bob"
  );
  // 没有可识别分隔符时退回 Tab，仍按 1 列报错并给出当前分隔符
  const single = ToolsCore.renderTemplate("only\nvalue", { delimiter: "auto", template: "{1}" });
  assert.equal(single.ok, false);
  assert.ok(single.message.includes("按「Tab」只分出 1 列"));
});

/* ---------------- 单条多行 INSERT ---------------- */

test("INSERT 多行：表头列名 + 自动数字/字符串引号", () => {
  const input = "order_no\tamount\tstatus\nA001\t100\tPAID\nA002\t200\tREFUND";
  const res = ToolsCore.renderInsert(input, { table: "t_order" });
  assert.equal(res.ok, true);
  assert.equal(res.rows, 2);
  assert.equal(
    res.output,
    "INSERT INTO t_order (order_no, amount, status) VALUES\n('A001', 100, 'PAID'),\n('A002', 200, 'REFUND');"
  );
});

test("INSERT 多行：单引号转义、前导 0 保留为字符串、空值 NULL / 空串", () => {
  const input = "id\tprice\tname\tnote\ttag\n00123\t12.5\tO'Reilly\t\tx";
  const normal = ToolsCore.renderInsert(input, { table: "t_user" });
  assert.equal(normal.output, "INSERT INTO t_user (id, price, name, note, tag) VALUES\n('00123', 12.5, 'O''Reilly', '', 'x');");
  const withNull = ToolsCore.renderInsert(input, { table: "t_user", emptyAsNull: true });
  assert.equal(withNull.output, "INSERT INTO t_user (id, price, name, note, tag) VALUES\n('00123', 12.5, 'O''Reilly', NULL, 'x');");
});

test("INSERT 多行：手动列名 + 无表头 + 全部加引号", () => {
  const res = ToolsCore.renderInsert("1\talice\n2\tbob", {
    table: "t_user",
    hasHeader: false,
    columns: "id, name",
    insertQuote: "all"
  });
  assert.equal(res.output, "INSERT INTO t_user (id, name) VALUES\n('1', 'alice'),\n('2', 'bob');");
});

test("INSERT 多行：CSV 引号单元格 + 显式列名覆盖表头", () => {
  const res = ToolsCore.renderInsert('id,name\n1,"a,b"', { table: "t", columns: "uid, uname" });
  assert.equal(res.output, "INSERT INTO t (uid, uname) VALUES\n(1, 'a,b');");
});

test("INSERT 多行：错误提示（缺表名 / 缺列名 / 列数不匹配）", () => {
  assert.equal(ToolsCore.renderInsert("a\tb\n1\t2", {}).error, "EMPTY_TABLE");
  const noCols = ToolsCore.renderInsert("1\talice", { table: "t", hasHeader: false });
  assert.equal(noCols.error, "EMPTY_COLUMNS");
  assert.ok(noCols.message.includes("没有列名"));

  const tooFew = ToolsCore.renderInsert("a\tb\tc\n1\t2", { table: "t" });
  assert.equal(tooFew.error, "COLUMN_MISMATCH");
  assert.ok(tooFew.message.includes("第 1 条数据按「Tab」只分出 2 列，需要 3 列"));

  const tooMany = ToolsCore.renderInsert("a\tb\n1\t2\t3", { table: "t" });
  assert.equal(tooMany.error, "COLUMN_MISMATCH");
  assert.ok(tooMany.message.includes("分出 3 列，多于列名数量 2"));

  const emptyHeader = ToolsCore.renderInsert("a\t\n1\t2", { table: "t" });
  assert.equal(emptyHeader.error, "EMPTY_COLUMN_NAME");
});

test("INSERT 多行：只有表头返回 0 行，空输入返回空", () => {
  const headerOnly = ToolsCore.renderInsert("a\tb\n", { table: "t" });
  assert.equal(headerOnly.ok, true);
  assert.equal(headerOnly.rows, 0);
  assert.equal(headerOnly.output, "");
  assert.equal(ToolsCore.renderInsert("  ", { table: "t" }).output, "");
});

/* ---------------- 固定 INSERT 模板（只提供变量列，模板里混有固定 SQL/JSON） ---------------- */

test("INSERT 模板：完整 INSERT 模板 + 变量列（表头名字占位）", () => {
  const template = [
    "INSERT INTO ucenter_authorize",
    "(source_bid, uid, source_openid, target_bid, agreement_content)",
    "values",
    `('SW', {uid}, {source_openid}, 'NGE', '{"agreementItems":["abc"],"okBntText":"同意"}'),`
  ].join("\n");
  const input = "uid\tsource_openid\n1001\topenid_aaa\n1002\topenid_bbb";
  const res = ToolsCore.renderInsertTemplate(input, { template });
  assert.equal(res.ok, true);
  assert.equal(res.rows, 2);
  assert.equal(
    res.output,
    [
      "INSERT INTO ucenter_authorize",
      "(source_bid, uid, source_openid, target_bid, agreement_content)",
      "values",
      `('SW', 1001, 'openid_aaa', 'NGE', '{"agreementItems":["abc"],"okBntText":"同意"}'),`,
      `('SW', 1002, 'openid_bbb', 'NGE', '{"agreementItems":["abc"],"okBntText":"同意"}');`
    ].join("\n")
  );
});

test("INSERT 模板：无表头用 {0} {1}；写在引号里的占位符原样替换并转义单引号", () => {
  const template = "INSERT INTO t (id, name) VALUES\n({0}, '{1}'),";
  const res = ToolsCore.renderInsertTemplate("1\tO'Reilly\n2\tbob", {
    template,
    hasHeader: false
  });
  assert.equal(res.ok, true);
  assert.equal(res.output, "INSERT INTO t (id, name) VALUES\n(1, 'O''Reilly'),\n(2, 'bob');");
});

test("INSERT 模板：支持 ${列名}、全部加引号、空值写 NULL", () => {
  const input = "id\tname\n1\t\n2\talice";
  const template = "INSERT INTO t (id, name) VALUES (${id}, {name});";
  const auto = ToolsCore.renderInsertTemplate(input, { template, emptyAsNull: true });
  assert.equal(auto.ok, true);
  assert.equal(auto.output, "INSERT INTO t (id, name) VALUES (1, NULL),\n(2, 'alice');");
  const all = ToolsCore.renderInsertTemplate(input, { template, insertQuote: "all" });
  assert.equal(all.output, "INSERT INTO t (id, name) VALUES ('1', ''),\n('2', 'alice');");
});

test("INSERT 模板：错误提示（无 VALUES / 多个元组 / 缺表头列 / 列越界 / 空模板）", () => {
  const input = "uid\tname\n1\ta";
  assert.equal(ToolsCore.renderInsertTemplate(input, { template: "   " }).error, "EMPTY_TEMPLATE");
  assert.equal(
    ToolsCore.renderInsertTemplate(input, { template: "INSERT INTO t (a) VALUES" }).error,
    "NO_TUPLE"
  );
  assert.equal(
    ToolsCore.renderInsertTemplate(input, { template: "INSERT INTO t (a) SELECT {uid}" }).error,
    "NO_VALUES"
  );
  assert.equal(
    ToolsCore.renderInsertTemplate(input, {
      template: "INSERT INTO t (a) VALUES ({uid}), ({uid}),"
    }).error,
    "MULTIPLE_TUPLES"
  );
  const missing = ToolsCore.renderInsertTemplate(input, {
    template: "INSERT INTO t (a) VALUES ({nope});"
  });
  assert.equal(missing.error, "TEMPLATE_ERROR");
  assert.ok(missing.message.includes('表头里没有列 "nope"'));
  const outOfRange = ToolsCore.renderInsertTemplate(input, {
    template: "INSERT INTO t (a) VALUES ({3});"
  });
  assert.equal(outOfRange.error, "TEMPLATE_ERROR");
  assert.ok(outOfRange.message.includes("只分出 2 列"));
});

test("INSERT 模板：只有表头返回 0 行，空输入返回空", () => {
  const template = "INSERT INTO t (a) VALUES ({uid});";
  const headerOnly = ToolsCore.renderInsertTemplate("uid\n", { template });
  assert.equal(headerOnly.ok, true);
  assert.equal(headerOnly.rows, 0);
  assert.equal(headerOnly.output, "");
  assert.equal(ToolsCore.renderInsertTemplate("  ", { template }).output, "");
});
