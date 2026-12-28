# 我的工具箱 · Chrome 扩展

把平时梳理数据格式、写 SQL、处理文本常用的小工具放进同一个 Chrome 扩展：**点击扩展图标，在新标签页打开完整工具界面**，离线可用，不发任何网络请求。

目前包含 13 个小工具，左侧边栏按分组切换：

| 工具 | 用途 |
|---|---|
| **分隔符** | 离线复刻 [huatools my-split](https://www.huatools.com/my-split/)：自定义分隔符 ↔ 换行（去分隔符/去空行/去前后空格/换行转分隔符/行尾/行首/合一行） |
| **SQL IN** | 一列或多列值 → `'a', 'b', 'c'`、`(...)`、`('a', 'b'),` 元组，支持引号、转义、去重、NULL |
| **SQL 美化** | 子句换行、列表缩进、AND/OR 换行、子查询递归缩进，关键字大小写统一 |
| **排序去重** | 多行文本去重、自然排序、按长度排序、反转、去空行、加行号、加前后缀 |
| **正则** | 正则提取（整个匹配 / 第 N 组、去重、自定义连接符）与替换（支持 `$1` `$2` `$&`） |
| **编码转换** | URL 编解码、Base64 编解码（含 URL 安全）、Unicode `\uXXXX` 转义/反转义 |
| **哈希摘要** | 一次输出 MD5 / SHA-256 / SHA-512（按原始文本 UTF-8 计算） |
| **时间戳转换** | 时间戳 ↔ 日期（时区/秒毫秒，支持批量多行）、两行时间算差值（毫秒/秒/分/时/天）、日期加减偏移（`+7d` `-30m`），并可获取当前时间戳 |
| **JSON** | 格式化/压缩/校验、JSONL ↔ JSON 数组、字符串转义反转义、递归提取某个 key 的所有值 |
| **模板** | 多行多列数据 → **单条多行 INSERT（VALUES）**、**固定 INSERT 模板（只填变量）** 或自定义模板批量生成 SQL/代码；自动识别分隔符、数字/字符串引号、单引号转义、空值 NULL |
| **对比** | 双输入（左旧/右新）行级 diff，彩色增删高亮、行号、行内词级高亮；可忽略首尾空格/大小写/空行，只显示差异，支持交换左右、复制差异行 |
| **CSV/JSON** | CSV → JSON（首行表头转对象数组 / 无表头转二维数组，可选自动识别数字/布尔）与 JSON → CSV（对象数组，字段取并集、缺失补空、自动加引号转义），自动识别分隔符 |
| **Cron** | 解析 Cron 表达式（5 段 Linux / 6 段 Spring），输出字段释义 + 接下来 N 次执行时间（可切时区） |

> 除「对比」外所有工具**共享同一个输入框**：切换 tab 时输入保留，上一个工具的结果可以继续在下一个工具里处理（最轻量的“流水线”；「作为输入」按钮可把结果直接回填到输入框，跨工具仍靠共享输入框切 tab 衔接）。「对比」有左右两个输入框，右侧内容单独保存，切换工具不丢。

---

## 安装（只需一次）

1. 打开 `chrome://extensions/`
2. 右上角打开 **开发者模式**
3. 点 **加载已解压的扩展程序**
4. 选择目录：`~/Documents/my/myproject/浏览器拓展/my-toolbox/dist/chrome-extension`（刚克隆还没有该目录时，先在项目根目录执行 `python3 build.py` 生成）
5. 建议把扩展固定到工具栏（拼图图标 → 图钉）

---

## 日常使用

| 场景 | 操作 |
|---|---|
| 处理网页里选中的文本 | 选中文本 → 点工具栏扩展图标（或右键「用我的工具箱处理选中文本」）→ 新标签页打开，自动填入并转换 |
| 手动输入 / 大文本 | 点扩展图标 → 新标签页里粘贴到左侧“输入”，右侧实时出结果 |
| 切换工具 | 点左侧边栏（分组：文本处理 / 数据格式 / 开发辅助），选中的工具会高亮，并记住上次使用的工具；`⌘K` / `Ctrl+K` 把焦点送到侧边栏当前工具，再用 `↑` `↓` `Home` `End` 切换（`Esc` 回到输入框）；窗口窄于 960px 时自动折叠成图标栏（悬停看名称，`title` 提示） |
| 直达某个工具 | 地址栏加 hash 可收藏：`app.html#split`、`app.html#sql-in`、`app.html#sql-format`、`app.html#sort-dedupe`、`app.html#regex`、`app.html#codec`、`app.html#hash`、`app.html#timestamp`、`app.html#json`、`app.html#template`、`app.html#diff`、`app.html#csv-json`、`app.html#cron`（旧地址 `#encode-time` 会自动跳到编码转换） |
| 继续处理结果 | 点「作为输入」把结果回填到输入框继续用当前工具处理；或复制右侧结果，切到另一个 tab 粘贴（共享输入框，切工具不清空当前文本） |

通用操作：

- 左侧输入框支持「打开文件」或把文本文件拖进去（读入时自动去掉 UTF-8 BOM）
- 「清空」只清空左侧/共享输入（不会误清对比工具右侧的输入），并可在提示条里点「撤销」恢复
- 右侧「作为输入」把结果回填到左侧输入框，继续用当前工具处理（可撤销）
- 右侧「复制」复制结果；「保存」按当前工具命名导出，如 `my-toolbox-sql-in-<时间>.txt`、`my-toolbox-json-<时间>.json`、`my-toolbox-template-<时间>.sql`；只有「分隔符」按原站点行为导出 CRLF，其余按 LF
- 每个工具的选项栏末尾有「填入示例」按钮：一键填入示例数据 + 示例选项看效果（可撤销）；有多个操作模式的工具会**按当前模式**填入对应示例（如 JSON / 编码时间 / 模板 / CSV/JSON）
- 输入、当前工具、各工具的选项都保存在本机 `chrome.storage.local`；关闭/刷新标签页后恢复
- 每个工具左上角/上方有自己的选项栏，改选项立刻重算
- 大文本（超过 100KB）输入停止 150ms 后才重算，避免逐键同步计算卡顿

### 工具 1：分隔符

- 选项：去分隔符（默认勾）、去空行（默认勾）、去前后空格（默认不勾）
- 分隔符输入框支持 `,` `，` `\t` `'` `;` `|` `、` 快捷按钮；`\t` 表示 Tab
- 「对结果」按钮作用于右侧结果：换行转分隔符、行尾加分隔符、行首加分隔符、合一行
- 行为与原网站逐条对齐（默认选项、按钮语义、去空行里的整体 trim 等）

### 工具 2：SQL IN

| 选项 | 说明 |
|---|---|
| 输出形式 | `列表（用于 IN）` → `'a', 'b'`；`带括号 (...)` → `('a', 'b')`；`元组（每行多列）` → `('a', 'b'),\n('c', 'd')` |
| 引号 | 单引号 `'` / 双引号 `"` / 不引用（数字等） |
| 列分隔符 | 元组模式专用：Tab（默认）/ 逗号 / 竖线 |
| 去重 | 默认开，保留首次出现顺序 |
| 去首尾空格 | 默认开 |
| 跳过空行 | 默认开 |
| 转义引号 | 默认开：`'` → `''`，`"` → `""` |
| 空值转 NULL | 默认关；开启后空单元格/空值输出 `NULL`，否则输出 `''` |
| 末尾加分号 | 默认关；元组模式在最后加 `;` |

### 工具 3：SQL 美化

把压成一行的 SQL 格式化成多行：主要子句换行、列表逐项缩进、`AND`/`OR` 换行、括号里的子查询递归缩进。轻量 tokenizer 实现，不做完整语法解析；字符串、引号标识符（`"..."` / `` `...` `` / `[...]`）、`--` 与 `/* */` 注释、数字原样保留，未识别的符号也不会丢。

| 选项 | 说明 |
|---|---|
| 缩进 | 2 个空格（默认）/ 4 个空格 / Tab |
| 关键字 | `大写`（默认）/ `小写` / `保持原样`；限定名里的关键字（如 `t.order`）按标识符保留 |

示例：

```sql
SELECT
  a.id,
  a.order_no,
  b.name
FROM t_order a
LEFT JOIN t_user b ON a.uid = b.id
WHERE a.status = 'PAID'
  AND a.amount BETWEEN 10 AND 500
GROUP BY
  a.id,
  a.order_no,
  b.name
ORDER BY
  a.id DESC
LIMIT 10;
```

规则说明：

- 换行子句：`SELECT`、`FROM`、`WHERE`、`JOIN` 系列、`GROUP BY`、`ORDER BY`、`HAVING`、`LIMIT`、`OFFSET`、`UNION`、`INSERT INTO`、`VALUES`、`SET`、`UPDATE`、`DELETE FROM`、`RETURNING` 等
- `SELECT` / `GROUP BY` / `ORDER BY` / `SET` / `VALUES` / `RETURNING`：关键字后换行，每项一行缩进；`SELECT DISTINCT` 留在同一行
- `WHERE` / `HAVING` / `JOIN ... ON`：`AND`、`OR` 换行缩进，`BETWEEN x AND y` 里的 `AND` 不拆
- 函数调用（`COUNT(*)`）、`IN (1, 2, 3)` 保持一行；子查询 `(SELECT ...)` 换行并递归缩进
- 多条语句之间空一行

### 工具 4：排序去重

| 选项 | 说明 |
|---|---|
| 排序 | 保持原顺序 / 升序（自然，`item2` 排在 `item10` 前）/ 降序 / 长度升序 / 长度降序 / 反转原顺序 |
| 去重 | 默认开，保留首次出现 |
| 忽略大小写 | 去重时忽略大小写（保留首次出现的写法） |
| 去首尾空格 | 默认开 |
| 去空行 | 默认开 |
| 加行号 | 默认关，每行前加 `1. `、`2. `… |
| 行首 / 行尾 | 可选给每行统一加前缀/后缀 |

### 工具 5：正则

| 选项 | 说明 |
|---|---|
| 操作 | 提取匹配 / 替换 |
| 正则 | 正则本体（不要写两侧斜杠），如 `id=(\d+)` |
| 标志 | `g` 全局（默认开）、`i` 忽略大小写、`m` 多行（默认开）、`s` 点号匹配换行 |
| 提取组 | 仅提取模式：`0` = 整个匹配，`1`/`2`… = 第 N 个括号捕获组 |
| 连接 | 提取结果用 换行 / 逗号+空格 / 空格 / 分号+空格 连接 |
| 去重 | 提取结果去重，保留首次出现顺序 |
| 替换为 | 仅替换模式：支持 JS 替换语法 `$1` `$2` `$&`，留空即删除匹配 |

安全保护：扩展环境里正则运算放在 `regex-worker.js` 独立线程执行，**超过 800ms 直接终止 Worker** 并提示“正则执行超时（可能存在回溯爆炸）”；语法错误即时提示。直接以 `file://` 调试时浏览器禁止加载 Worker，会自动回退主线程同步计算。

### 工具 6：编码转换

| 操作 | 说明 |
|---|---|
| URL 编码 / 解码 | 默认按参数值（`encodeURIComponent`）；编码可选“整个 URL（`encodeURI`）”；解码会先去掉首尾空白 |
| Base64 编码 / 解码 | 按 UTF-8 编解码，支持中文；编码可选 URL 安全（`- _`，去掉 `=`）；解码自动兼容 URL 安全与省略的 `=` |
| Unicode 转义 / 反转义 | 非 ASCII 字符 → `\uXXXX`（按 UTF-16 码元，emoji 输出代理对），支持多行原样保留 |

### 工具 7：哈希摘要

输入任意文本，一次输出三种摘要（带标签逐行对齐，方便复制/核对）：

```text
MD5     5d41402abc4b2a76b9719d911017c592
SHA-256 2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824
SHA-512 9b71d224bd62f3785d96d46ad3ea3d73319bfbc2890caadae2dff72519673ca72323c3d99ba5c11d7c7acc6e14b8c5da0c4663475c2e5c3adef46f73bcdec043
```

按原始文本的 UTF-8 字节计算，不会自动 trim（空格/换行都参与哈希）；空文本不出结果。

### 工具 8：时间戳转换

| 操作 | 说明 |
|---|---|
| 时间戳 → 日期 | 支持单行或多行；输入单位 自动识别（10 位当秒、13 位当毫秒）/ 秒 / 毫秒；时区 `Asia/Shanghai`（默认）/ `UTC` / 本机时区；可选显示 `.SSS` 毫秒 |
| 日期 → 时间戳 | 支持 `YYYY-MM-DD HH:mm:ss`、`YYYY-MM-DD HH:mm:ss.SSS`、`YYYY-MM-DD`、`YYYY/MM/DD`、带 `Z`/时区偏移的 ISO；按所选时区解释无时区时间；输出单位 毫秒/秒；非法日期（如 2026-02-31）会提示行号 |
| 时间差 | 输入恰好两行时间，每行可以是时间戳（按输入单位，默认自动识别秒/毫秒）或日期（按所选时区解释），可混用；输出 A/B 两行各自日期、拆解后的差值（天 时 分 秒 毫秒）以及差值总毫秒、总秒（不足 1 秒带 3 位小数）；B 早于 A 时差值为负 |
| 日期加减 | 每行 `时间 + 空格 + 偏移`，时间为时间戳或日期（同上），偏移单位 `w` 周 / `d` 天 / `h` 时 / `m` 分 / `s` 秒 / `ms` 毫秒，可带正负号并复合（`+7d`、`-30m`、`+1d2h30m`、`+1d-12h`）；输出计算结果日期与秒/毫秒时间戳，多行批量时每行结果间空一行 |
| 获取当前时间戳 | 选择「获取当前时间戳」模式，输出当前日期时间 + 秒级/毫秒级时间戳（按所选时区显示当前时间）；点「刷新当前时间」重新读取；该模式不需要输入 |

时间差 / 日期加减示例：

```text
输入（时间差）：
1700000000000
2023-11-17 09:17:25

输出：
时间 A  2023-11-15 06:13:20
时间 B  2023-11-17 09:17:25
差值  2 天 3 小时 4 分 5 秒
差值（毫秒）  183845000
差值（秒）  183845
```

```text
输入（日期加减）：
2023-11-15 06:13:20 +7d
1700000000000 -30m

输出：
结果  2023-11-22 06:13:20
时间戳（秒）  1700604800
时间戳（毫秒）  1700604800000

结果  2023-11-15 05:43:20
时间戳（秒）  1699998200
时间戳（毫秒）  1699998200000
```

错误提示：时间差行数不为 2 会提示当前行数；某行既不是合法时间戳也不是合法日期会提示行号；日期加减缺少偏移或偏移单位不在 `w/d/h/m/s/ms` 内会提示行号与示例写法。

### 工具 9：JSON

> 连贯操作：粘贴 JSON 后默认已按「格式化」在右侧显示；结果区上方还有「对结果：**格式化 / 压缩为一行 / 转义为字符串 / 反转义**」按钮，直接作用于右侧结果，**不需要复制再切换下拉**。典型流程：粘贴 → 看格式化结果 → 点「压缩为一行」→ 复制。

| 操作 | 说明 |
|---|---|
| 格式化 | 解析后按所选缩进（2 空格 / 4 空格 / Tab）输出；可选递归**排序键** |
| 压缩 | 去掉所有空白输出单行 JSON；同样支持排序键 |
| 校验 | 合法时输出类型摘要（对象/数组/键数/项数…），非法时提示解析错误 |
| JSONL → JSON 数组 | 每行一条 JSON 转成标准 JSON 数组；空行跳过；某行非法会提示“第 N 行” |
| JSON 数组 → JSONL | JSON 数组拆成每行一条；非数组提示错误 |
| 转义为 JSON 字符串 | 把任意文本变成 JSON 字符串字面量（如 `"a\"b\n新的一行"`）；可取消“两侧加引号”只留转义内容 |
| JSON 字符串反转义 | 解析 JSON 字符串（带引号或不带引号的转义片段都可）还原真实文本 |
| 提取 key 的所有值 | 递归查找所有层级的同名 key（支持单个 JSON 或 JSONL 日志），字符串值原样输出、其他值输出紧凑 JSON；可去重 |

### 工具 10：模板

多行多列数据（Excel/CSV 粘贴，数据分隔默认 **自动识别** Tab / 逗号 / 竖线 / 分号 / 连续空白）+ 三种生成方式：

#### 方式一：单条多行 INSERT（默认）

填好「表名」，列名留空就用首行表头，自动生成 `INSERT INTO t_order (order_no, amount, status) VALUES ('A001', 100, 'PAID'), ('A002', 200, 'REFUND');`（点工具栏「填入示例」可看实际效果）。

| 选项 | 说明 |
|---|---|
| 表名 | 原样写入，支持 `db.t_order` 或按方言带反引号/引号 |
| 列名 | 逗号分隔；留空则用表头；列数不匹配会报“第 N 条数据按「分隔符」只分出 X 列，需要 Y 列” |
| 值引号 | `自动`：纯数字不加引号、带前导 0（如 `00123`）保留为字符串、其余加 `'…'` 并把 `'` 转义成 `''`；`全部加引号`：所有值都当字符串 |
| 空值写 NULL | 空单元格输出 `NULL`，否则输出 `''` |
| 首行是表头 / 去单元格空格 / 跳过空行 | 与自定义模板共用 |

#### 方式二：固定 INSERT 模板（只填变量）

固定 SQL 里混着大量不变的 JSON、时间、常量，每次只换几个变量时用：把整条 `INSERT ... VALUES (...)` 模板粘到「模板」框，变量位置写占位符，左侧数据**只需要提供变量列**。工具只展开 VALUES 里的那一行元组，INSERT 前缀只输出一次。

```text
数据（只填变量列，首行表头）：
uid	source_openid
1001	openid_aaa
1002	openid_bbb

模板（整条 INSERT 原样粘贴，变量换成 {列名}）：
INSERT INTO ucenter_authorize
(source_bid, uid, source_openid, target_bid, agreement_version, agreement_content, expired_time, scene, mode, target_id)
values
('SW', {uid}, {source_openid}, 'NGE', 1, '{"agreementItems":["..."],"okBntText":"同意授权"}', '2036-12-25 00:00:00', 'fund-asset-allocation', 1, NULL),

输出：
INSERT INTO ucenter_authorize
(source_bid, uid, source_openid, target_bid, agreement_version, agreement_content, expired_time, scene, mode, target_id)
values
('SW', 1001, 'openid_aaa', 'NGE', 1, '{"agreementItems":["..."],"okBntText":"同意授权"}', '2036-12-25 00:00:00', 'fund-asset-allocation', 1, NULL),
('SW', 1002, 'openid_bbb', 'NGE', 1, '{"agreementItems":["..."],"okBntText":"同意授权"}', '2036-12-25 00:00:00', 'fund-asset-allocation', 1, NULL);
```

| 写法 | 含义 |
|---|---|
| `{列名}` | 按首行表头取值，如 `{uid}` |
| `${列名}` | 同上（兼容自定义模板的写法） |
| `{0}` `{1}` | 按列号取值（从 0 开始；表头行不参与） |

规则：

- 占位符不包引号时（`{uid}`）：纯数字原样输出，其余自动加 `'…'` 并转义单引号；「值引号」选「全部加引号」则全当字符串；空值按「空值写 NULL」开关输出 `NULL` / `''`
- 占位符写在单引号里（`'{name}'`）：原样替换并转义单引号，不重复加引号
- 模板末尾的 `,`、`;` 会自动去掉再统一拼接；模板里只能保留一行 `(...)` 元组，多行会提示删掉多余行
- 固定 SQL 里的 JSON `{...}` 不会被当成占位符（占位符只认 `{列名}` / `{0}` 这种写法）

#### 方式三：模板（自定义）

每行数据按模板生成一段 SQL/代码，模板是多行输入框：

| 写法 | 含义 |
|---|---|
| `{0}` `{1}` … | 按列号引用（从 0 开始） |
| `${列名}` | 按首行表头引用（需要勾选“首行是表头”） |

示例模板：`UPDATE t_order SET status='{2}' WHERE order_no='{0}' AND amount={1};`（配合工具栏「填入示例」的数据即可看到效果）。

CSV 双引号包裹的单元格（含逗号）也能正确解析；列越界或表头没有该列时会提示“第 N 条数据…”而非静默生成错误 SQL。

### 工具 11：对比

双输入布局：左侧「旧文本（左）」、右侧「新文本（右）」，下方是彩色 diff 结果（删除行红底、新增行绿底、顶部有 `+新增 / -删除 / 未变` 统计）。每行带旧/新文本行号；变更行的行内会高亮词级差异（公共前后缀不变，中间变化段加深）。「复制」得到统一 diff 文本，「复制差异行」只复制以 `- ` / `+ ` 开头的差异行：

```text
--- 旧文本
+++ 新文本
  same line
- old line
+ new line
```

| 选项 | 说明 |
|---|---|
| 忽略首尾空格 | 比较时 `trim()` 每行，忽略缩进/尾随空格差异 |
| 忽略大小写 | 比较时忽略大小写 |
| 忽略空行 | 空白行不参与比较 |
| 只显示差异行 | 隐藏相同行，只看增删 |
| 交换左右 | 一键交换两份文本 |

实现说明：行级 LCS diff，先剥离公共前后缀再做动态规划回溯；中间部分超过 400 万格（约 2000×2000 行全不同）时退化为“整体删除 + 整体新增”，避免大文本占用过多内存。diff 渲染全部用 DOM `textContent` 构建，文本里的 HTML 不会被解析。行内词级高亮用 `ToolsCore.diffWords()` 对删除/新增行按连续变更块两两配对，按 token 公共前后缀算出变化段。

### 工具 12：CSV/JSON

| 操作 | 说明 |
|---|---|
| CSV → JSON | 首行默认当表头，每行数据生成一个对象；取消「首行是表头」则输出二维数组。支持双引号包裹和 `""` 转义（Excel/CSV 粘贴格式）；表头重名自动加 `_2` 后缀、空表头补 `列N`；某行列数多于表头时提示“第 N 行有 X 列，多于表头的 Y 列” |
| JSON → CSV | 输入对象数组，字段取所有对象 key 的并集（按首次出现顺序），缺失字段补空；值含分隔符/引号/换行/首尾空白时自动用双引号包裹并把 `"` 写成 `""`；嵌套对象/数组转成紧凑 JSON 字符串；支持关闭「输出表头」 |
| 分隔符 | 默认自动识别（逗号/Tab/分号/竖线）；也可手动指定 Tab（Excel 粘贴）/逗号/分号/竖线 |
| 自动识别类型（CSV → JSON） | 默认关；开启后纯数字转 number、`true`/`false` 转 boolean。用「能无损往返」判断：`00123`（前导 0）、`1.50`、超过安全精度的长 ID 仍保留为字符串 |

错误提示：JSON 非法带行列号；输入不是数组提示“需要是对象数组”；数组元素不是对象提示第几项；CSV 数据行列数多于表头提示行号。

### 工具 13：Cron

输入一条 Cron 表达式，输出**字段解析**（每段允许值的中文释义）+ **接下来 N 次执行时间**（默认 5 次，可选 1-50）。

| 项 | 说明 |
|---|---|
| 段数 | 支持 5 段（Linux crontab：`分 时 日 月 周`，秒固定 0）和 6 段（Spring `@Scheduled` / Quartz：`秒 分 时 日 月 周`），按段数自动判断 |
| 语法 | `*`、`?`（等价于不限）、`a`、`a-b`、`a,b`、`a-b/n`、`*/n`、`a/n`（a 到上限、步长 n）；月支持 `JAN`-`DEC`，周支持 `SUN`-`SAT` 缩写 |
| 周 | `0`-`7`，`0` 和 `7` 都是周日；日与周同时受限时按标准 cron 语义取「或」（任一匹配即触发） |
| 时区 | `Asia/Shanghai`（默认）/ `UTC` / 本机时区 |

错误提示：段数不对会说明需要 5 或 6 段；某段非法会指出“第 N 段（时）：超出允许范围 0-23”等；像 `0 0 0 31 2 *` 这种永不存在的日期返回“接下来 8 年内找不到匹配的执行时间”。

---

## 目录结构

```text
~/Documents/my/myproject/浏览器拓展/my-toolbox/
├── README.md
├── build.py                       # 构建脚本（Python 3，无第三方依赖）
├── src/
│   ├── core.js                    # 分隔符 ↔ 换行互转纯逻辑
│   ├── tools-core/                # 各工具纯逻辑，一工具一文件，挂在全局 ToolsCore 上
│   │   ├── shared.js              # 公共函数（normalizeNewlines / parseColumnSeparator），必须最先加载
│   │   ├── sql-in.js              # SQL IN / 元组生成
│   │   ├── sql-format.js          # SQL 美化（轻量 tokenizer + 行级格式化）
│   │   ├── sort.js                # 文本排序 / 去重 / 清洗
│   │   ├── regex.js               # 正则提取 / 替换（独立，不依赖 shared.js）
│   │   ├── text-codec.js          # 编码转换（URL / Base64 / Unicode）
│   │   ├── hash.js                # 哈希摘要（MD5 / SHA-256 / SHA-512）
│   │   ├── timestamp.js           # 时间戳 ↔ 日期（时区换算函数供 cron 复用）
│   │   ├── json.js                # JSON 工具
│   │   ├── template.js            # 批量模板生成
│   │   ├── diff.js                # 文本对比（行级 diff）
│   │   ├── csv-json.js            # CSV ↔ JSON 互转（复用 json/template 的解析）
│   │   └── cron.js                # Cron 表达式解析（复用 timestamp 的时区函数）
│   ├── icons/icon.svg             # 图标源文件
│   ├── tools/
│   │   ├── split-tool.js          # 工具：分隔符
│   │   ├── sql-in-tool.js         # 工具：SQL IN
│   │   ├── sql-format-tool.js     # 工具：SQL 美化
│   │   ├── sort-tool.js           # 工具：排序去重
│   │   ├── regex-tool.js          # 工具：正则（含 Worker 超时保护）
│   │   ├── text-codec-tool.js     # 工具：编码转换
│   │   ├── hash-tool.js           # 工具：哈希摘要
│   │   ├── timestamp-tool.js      # 工具：时间戳转换
│   │   ├── json-tool.js           # 工具：JSON
│   │   ├── template-tool.js       # 工具：模板（单条多行 INSERT / 固定 INSERT 模板 / 自定义模板）
│   │   ├── diff-tool.js           # 工具：文本对比（双输入 + 彩色 diff）
│   │   ├── csv-json-tool.js       # 工具：CSV/JSON
│   │   └── cron-tool.js           # 工具：Cron
│   └── chrome/
│       ├── manifest.json          # Manifest V3（无 default_popup：点击图标由 background 开标签页）
│       ├── app.html / app.css     # 工具箱页面壳 + 样式（左侧分组导航、双输入 / 彩色 diff / 模板输入框）
│       ├── app.js                 # 页面壳：侧边栏分组导航、共享输入输出、双输入布局、持久化、复制/保存/打开文件、异步计算、diff 渲染
│       ├── background.js          # action.onClicked / 右键菜单：带入选中文本 + 打开新标签页
│       ├── regex-worker.js        # 正则 Web Worker（独立线程执行，可超时终止）
│       └── icons/                 # 16/32/48/128 PNG
├── tests/
│   ├── core.test.js               # 分隔符逻辑单测
│   ├── tools_core.test.js         # SQL IN / SQL 美化 / 排序去重 / 正则 / 编码转换 / 哈希摘要 / 时间戳 / JSON / 模板 / diff / CSV↔JSON / Cron 逻辑单测
│   ├── regex_worker.test.js       # 正则 Worker 消息协议测试
│   └── chrome_extension.test.js   # manifest 与 background.js 行为测试（假 chrome API）
└── dist/
    └── chrome-extension/          # 构建产物：加载这个目录到 Chrome
```

页面壳与工具的关系：

```text
app.html
 ├─ core.js + tools-core/*.js    纯函数，可单测（shared.js 最先加载）
 ├─ tools/*.js                  每个工具注册 { id, label, defaultState, placeholders, mount() }；对比工具额外声明 dualInput 与 renderOutput
 └─ app.js                       侧边栏分组导航 / 共享输入输出 / 复制保存 / storage / toast
        ▲
background.js：点击图标 / 右键菜单 → 抓选中文本写 storage.session → 新标签页 app.html
```

### 后续开发指南

依赖：Python 3（构建，无第三方依赖）、Node.js（跑单测，使用内置 `node --test`）。不需要 `npm install`。

#### 加一个新工具

1. 纯逻辑写进 `src/tools-core/<工具名>.js`（挂在全局 `ToolsCore` 上，便于单测；需要 `normalizeNewlines` 等公共函数时在文件头从 `ToolsCore` 取用，不要跨文件直接调用）。
2. 在 `src/tools/` 新建 `xxx-tool.js`，调用 `Toolbox.tools.push({...})` 注册：

```js
Toolbox.tools.push({
  id: "xxx", // 同时用作地址栏 hash：app.html#xxx
  label: "工具名", // 侧边栏与工作区标题显示
  group: "文本处理", // 可选：侧边栏分组（文本处理 / 数据格式 / 开发辅助，顺序由 app.js 的 GROUP_ORDER 决定；缺省归入「其他」）
  desc: "一句话说明工具用途", // 可选：显示在工作区标题下方 + 侧边栏悬停提示
  icon: '<svg viewBox="0 0 24 24" …>…</svg>', // 可选：侧边栏/标题内联 SVG（静态字符串，缺省不显示图标）
  defaultState: { /* 默认选项 */ },
  placeholders: { input: "…", output: "…" }, // 可选；dualInput 时用 input2
  dualInput: false, // 可选：true 时显示右侧第二个输入框（参考 diff-tool.js）
  labels: { input, output, input2 }, // 可选：输入/结果标题（参考 diff-tool.js）
  example: { state: { /* 示例选项 */ }, input: "…", input2: "…" }, // 可选：工具栏自动加「填入示例」按钮；也可写成函数 example(state) { return { state, input } } 按当前选项返回不同示例
  exportFile: { ext: "sql", crlf: false }, // 可选：保存文件扩展名与 CRLF（默认 txt / LF）
  mount(container, shell, initialState) {
    container.innerHTML = `<div class="tool-controls">…选项 HTML…</div>`;
    // 绑定事件；改动选项时 shell.saveToolState(); shell.recompute();
    return {
      getState() { /* 返回需持久化的选项（不能含函数/DOM） */ },
      compute(input, input2) {
        // 返回 { output, hint }，或 Promise（页面壳会丢弃过期结果）
        return { output: "", hint: "" };
      },
      // 可选：
      renderOutput(container, result) {}, // 自定义可视化结果（output textarea 仍保存纯文本）
      unmount() {} // 切走工具时释放 Worker/定时器等
    };
  }
});
```

3. 在 `src/chrome/app.html` 里按顺序补脚本标签：纯逻辑 `<script src="tools-core/xxx.js"></script>`（放在 `shared.js` 之后），界面 `<script src="tools/xxx-tool.js"></script>`。
4. 在 `tests/tools_core.test.js` 的 require 列表里补上新纯逻辑文件；`tests/` 补纯逻辑单测；`tests/chrome_extension.test.js` 的产物文件清单里补上新文件。
5. 执行 `python3 build.py && node --test tests/*.test.js`，再在 `chrome://extensions/` 刷新扩展（`build.py` 会自动复制整个 `src/tools/` 与 `src/tools-core/`）。

#### shell（页面壳）API

| 方法 | 说明 |
|---|---|
| `getInput()` / `getInput2()` / `getOutput()` | 读左侧输入 / 右侧输入（dualInput）/ 当前结果文本 |
| `setInput(v)` / `setInput2(v)` / `setOutput(v)` | 写输入 / 右侧输入 / 结果文本（“对结果”操作按钮常用） |
| `setPlaceholders(input, output, input2?)` | 更新文本框 placeholder |
| `saveToolState()` | 把当前工具 `getState()` 存进 `toolboxToolStates` |
| `recompute()` | 按当前选项重算（同时递增内部序号，丢弃还在途的异步结果） |
| `copyText(text)` | 复制任意文本（带 `execCommand` 兜底），返回 `Promise<boolean>` |
| `setHint(msg)` / `toast(msg, options?)` / `updateStats()` | 提示条 / 短暂 toast（`options: { actionLabel, onAction }` 可带撤销按钮） / 刷新字数统计 |
| `persistInputSoon()` | 300ms 防抖保存输入（`pagehide`/`visibilitychange` 会立即保存） |

#### 本地存储 key

| key | 位置 | 内容 |
|---|---|---|
| `splitToolInput` | `storage.local` | 左侧/共享输入（超过 1MB 不保存） |
| `splitToolInputRight` | `storage.local` | 对比工具右侧输入 |
| `toolboxToolStates` | `storage.local` | 各工具选项，按工具 `id` 分组 |
| `toolboxActiveTool` | `storage.local` | 上次使用的工具 id |
| `pendingText` | `storage.session` | background 带入的选中文本，读取后清除 |

#### 几个约束 / 坑

- 工具 HTML 通常用 JS 模板字符串拼接：内容里如果是字面量 `${列名}`（如模板工具提示），要写成 `\${列名}`，否则会被当成插值。
- 有异步计算（如正则 Worker）时，让 `compute` 返回 Promise，并在 `unmount()` 里清理线程；页面壳用 `computeSeq` 防止旧结果覆盖新结果。
- 正则 Worker 超时按 Worker 实例结算（`settleWorker`），避免旧请求超时误杀新 Worker。
- 持久化状态可能来自旧版本：`mount` 里用 `Object.assign({}, defaultState, initialState)` 合并，并兼容旧值（参考模板工具把旧的 `\\t` 迁移为 `auto`）。
- 页面壳在调用 `compute` 前会统一剥离输入开头的 UTF-8 BOM（`stripBom`），工具逻辑无需各自处理。
- 输入超过 100KB 时页面壳会延迟 150ms 再 `recompute()`；工具的 `compute` 需保持纯函数、可重复调用（异步用 Promise 返回即可）。
- `dist/chrome-extension/` 是构建产物，已加入 `.gitignore` **不入库**（避免与源码不同步）；每次改 `src/` 后重新 `python3 build.py` 生成并刷新扩展，不要手改 `dist/`。
- 单测命令用 `node --test tests/*.test.js`（不要省通配符，Node 24 会把目录当模块路径）。

---

## 重新构建 / 修改后生效

```bash
cd ~/Documents/my/myproject/浏览器拓展/my-toolbox

# 构建
python3 build.py

# 跑测试（先构建，因为扩展测试读取 dist 产物）
node --test tests/*.test.js
```

修改 `src/` 后重新 `python3 build.py`，然后在 `chrome://extensions/` 点该扩展的 **刷新** 按钮（↻）。

---

## 隐私与权限

| 权限 | 用途 |
|---|---|
| `storage` | 本机保存选项、上次输入、当前工具和标签页间传递的选中文本（`chrome.storage.local` / `session`） |
| `activeTab` + `scripting` | 点击扩展图标时读取当前页面选中的文本（只在点击图标后临时授权；`chrome://` 等受保护页面会自动忽略） |
| `contextMenus` | 选中文本右键菜单 |
| `clipboardWrite` | 复制结果 |

没有 `host_permissions`，没有网络请求；所有转换都在本地 JS 里完成。

---

## 常见问题

| 现象 | 处理 |
|---|---|
| 点扩展图标没有打开新标签页 | 确认在 `chrome://extensions/` 里扩展已启用，且加载目录是 `dist/chrome-extension`；修改代码后记得点刷新按钮 |
| 新标签页没有带入选中的文本 | 选中的是图片/受保护内容，或当前页是 `chrome://` 页面；直接粘贴即可 |
| 切换工具后输入还在 | 设计如此：除「对比」外的 12 个工具共享输入框，方便把上一个工具的结果复制后切到另一个工具继续处理 |
| 想清空保存的输入/设置 | 在 Chrome 扩展管理页移除扩展会一并清掉；或在工具页清空输入 |
| 想卸载扩展 | `chrome://extensions/` → 移除 |
