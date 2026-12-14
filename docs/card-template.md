# 卡片模板编写教程

这份文档教你怎么改 dsh-feishu-agent 的**卡片模板**：它决定机器人在飞书里发出来的那张卡片长什么样。

卡片模板就是一份**飞书卡片 2.0 JSON**。除了正常的卡片 JSON，插件额外认两种标记：

1. **占位符**：任意字符串里的 `{{name}}` 会被替换成实时内容（状态、结论、耗时等）。
2. **区块标记**：`body.elements` 里带 `"id": "<区块名>"` 的元素，会被整段替换成插件生成的元素；区块为空时整个元素被移除。

其余元素和属性原样透传，所以你可以自由加 `markdown`、`div`、`hr`、`collapsible_panel` 等 2.0 组件。

> 不想手写 JSON？看 [《让 Agent 帮你写卡片模板》](./card-template-agent.md)：设置页有「让 Agent 帮我写」「填入内置模板」「复制引导提示词」三个按钮，让 DSH Agent 按你的需求起草模板，你只负责粘贴和保存。

---

## 模板在哪里改、怎么生效

### 入口

**设置 → 飞书 Agent →「卡片」标签页 → 显示高级项**。打开「显示高级项」后，会出现两个与模板有关的字段（上方还有一块「不会写模板 JSON？」帮助面板，见 Agent 文档）。

收起「显示高级项」时，卡片区也会露出一行「卡片模板需要手写 JSON：让 Agent 帮我写」的直达入口，不用先展开高级项。

| 字段 | 配置键 | 作用 |
| --- | --- | --- |
| 模板 | `card.template` | 命名模板：内置名 `ticket` / `minimal`，或一个 JSON 文件路径 |
| 内联模板 JSON | `card.templateInline` | 直接写模板 JSON 文本；**非空时覆盖「模板」字段** |

解析优先级（从高到低）：

1. 内联模板 JSON（`card.templateInline` 非空时）
2. 内置命名模板（`ticket`、`minimal`）
3. JSON 文件路径（`card.template` 指向文件时）
4. 都没有 → 内置默认模板 `ticket`

注意：**内联模板写坏时直接退回默认模板**，不会回退到「模板」字段里填的命名模板或文件。

### 用文件放模板

「模板」字段除了 `ticket` / `minimal`，也可以写一个 JSON 文件路径：

- 相对路径相对插件数据目录 **`$DSH_HOME/feishu-agent/`**（`DSH_HOME` 未设置时是 `~/.dsh`），例如：

  ```text
  my-card-template.json
  templates/triage.json
  ```

  对应磁盘位置是 `$DSH_HOME/feishu-agent/my-card-template.json` 等。
- 绝对路径直接可用，例如 `/home/me/cards/triage.json`。
- 判定规则：值以 `.json` 结尾，或包含 `/`，才会被当成文件路径；否则按命名模板处理（认不出来就告警并退回默认模板）。
- 文件里必须是一份完整的卡片 JSON（不用做任何包装）。

### 什么时候生效

- 模板在**每条飞书消息开始处理时**解析一次。保存设置后，**从下一轮消息开始生效**；已经发出去的卡片不会按新模板重画。
- 文件模板也是每轮重新读取，改完文件同样下一轮生效，不需要重启 DSH。
- 修改模板只影响之后新开的卡片；正在跑的这一轮和已经发出的卡片都不会变。

### 写坏了会怎样

插件不会因为模板写坏而丢消息：

- 内联 JSON 非法：Host 只打一条告警，然后**使用默认模板**继续渲染。日志关键字：

  ```text
  feishu-agent: card.templateInline is not valid JSON (...); using the default template
  ```

- 文件读不到或不是合法 JSON：告警 `cannot read card template "<名字>" (...); using the default template`，退回默认模板。
- 命名模板认不出来：告警 `unknown card template "<名字>"; using the default template`，退回默认模板。

所以看到日志里出现上面这些关键字，就说明你写的模板没被用上。

### 一个安全提醒

模板内容会写进 profile 配置（`card.templateInline`）。**不要把 App Secret、token 或其他密钥写进模板**——这里只需要卡片 JSON。

---

## 快速开始

1. 打开 **设置 → 飞书 Agent →「卡片」标签页**，打开底部的「显示高级项」。
2. 在「内联模板 JSON」上方的「不会写模板 JSON？」帮助面板里，点 **「填入内置模板」**——编辑框里会填入内置默认模板 `ticket` 的完整 JSON。
3. 改一处最简单的：把 `header` 里的 `"template": "{{template}}"` 改成 `"template": "purple"`，或者删掉 `thinking` 那个折叠面板元素。
4. 看编辑框下方的**实时校验**：绿色「✓ 校验通过」说明 JSON 和卡片 2.0 规则都没问题；红色「模板有错误」会列出错误代码和位置；黄色「提醒」不影响使用。
5. 点页面底部的 **「保存」**，然后到飞书里给机器人发一条消息——**下一轮消息**就会用新模板出卡片。

> 不想改 JSON？点 **「让 Agent 帮我写」**，按 [Agent 引导文档](./card-template-agent.md) 让 Agent 按你的描述写一份。

---

## 卡片 2.0 骨架讲解

下面是一份最小可用的完整模板（等价于内置 `minimal`）：

```json
{
  "schema": "2.0",
  "config": {
    "update_multi": true,
    "width_mode": "fill",
    "summary": { "content": "{{title}}" }
  },
  "header": {
    "title": { "tag": "plain_text", "content": "{{title}}" },
    "subtitle": { "tag": "plain_text", "content": "{{subtitle}}" },
    "template": "{{template}}"
  },
  "body": {
    "elements": [
      { "tag": "markdown", "id": "result", "content": "" },
      {
        "tag": "div",
        "id": "footer",
        "text": { "tag": "plain_text", "content": "", "text_size": "notation", "text_color": "grey" }
      }
    ]
  }
}
```

各字段的作用：

| 字段 | 说明 |
| --- | --- |
| `schema` | **必须显式写 `"2.0"`**。不写时飞书按 1.0 解析，2.0 的属性会全部失效。 |
| `config.update_multi` | 是否为共享卡片。卡片 2.0 暂时只支持设为 `true`，照内置模板写 `true` 即可。 |
| `config.summary.content` | 会话列表里的消息预览文案。插件会在这里替换占位符，通常写 `{{title}}`。 |
| `config.width_mode` | 卡片宽度：`"fill"`（撑满聊天窗口）、`"compact"`（紧凑 400px），也可省略使用默认宽度。内置模板都用 `"fill"`。 |
| `config.streaming_mode` | 流式更新开关。本插件用整卡全量更新，内置模板写 `false`，不建议打开。 |
| `header.title` / `header.subtitle` | 卡片标题 / 副标题，`plain_text` 文本。一般直接放 `{{title}}` / `{{subtitle}}`。 |
| `header.template` | 标题栏颜色。写 `"{{template}}"` 跟随状态变色，也可以写死颜色，见下方枚举。 |
| `body.elements` | 卡片正文的元素数组，各种内容组件按顺序纵向排列。区块标记和占位符就作用在这里。 |

写卡片 2.0 必须记住两件事：

1. **卡片 2.0 未知属性会报错**（1.0 是静默忽略）。别写 1.0 时代的字段，也别自造属性名；`note` 组件在 2.0 已移除，页脚要写成 `div` + `plain_text`（`text_size: "notation"`、`text_color: "grey"`）。
2. 模板里的辅助 `"id"` 只是给插件看的标记，插件会把它映射成合法的 `element_id`（或以不合法为由丢掉），**不会原样发给飞书**。

`header.template` 可用的颜色枚举：`blue`、`wathet`、`turquoise`、`green`、`yellow`、`orange`、`red`、`carmine`、`violet`、`purple`、`indigo`、`grey`、`default`。

---

## 占位符

占位符写在**任意字符串值**里，渲染时替换成当前内容。共 13 个：

| 占位符 | 含义 | 示例值 |
| --- | --- | --- |
| `{{title}}` | 标题：状态图标 + 状态词 + 摘要。运行中是请求首行，结束后是结论摘要（没有摘要则仍是请求首行） | `⏳ 处理中 · 支付回调超时排查` / `✅ 已完成 · 已定位到回调超时原因` |
| `{{status}}` | 状态词 | `处理中` / `已完成` |
| `{{statusIcon}}` | 状态图标 | `⏳` / `✅` |
| `{{subtitle}}` | 副标题：运行中是会话短 ID，结束后是附注（如停止原因），多数时候为空 | `会话 a1b2c3d4e5f6` |
| `{{template}}` | 当前状态对应的标题颜色名（取自设置里五个状态颜色） | `blue` / `green` / `orange` / `red` / `grey` |
| `{{model}}` | 本轮使用的模型标识，可能为空 | `deepseek-chat` |
| `{{workspace}}` | 会话工作区的完整路径 | `/home/me/Projects/foo` |
| `{{sessionShort}}` | DSH 会话 ID 的末尾 12 位 | `a1b2c3d4e5f6` |
| `{{elapsed}}` | 本轮已耗时，随卡片更新 | `1m 12s` |
| `{{footer}}` | 纯文本页脚：耗时 · 本轮累计 token（↑输入 ↓输出）· 缓存命中率 · 模型 · 工作区缩写 | `耗时 12s · ↑121k ↓1.3k tok · 缓存 96% · deepseek-chat · …/Projects/foo` |
| `{{result}}` | 结论区 markdown：运行中是流式正文，结束后是模型的原始回答（正文没写处理建议时补 `advice`）；**占位符形式永远是单个 markdown 元素** | 回答原文 |
| `{{progress}}` | 步骤列表 markdown，每行一个步骤（保留最近 12 条）；`·` 后面是这一步的**调用描述**（Agent 给的 `description`，没有就给最能说明意图的参数），**不是**工具输出 | `📨 收到请求` / `✅ 调用 bash · 查看日志` |
| `{{ticket}}` | 从用户消息里提取的工单信息（工单号 / 优先级 / 来源 / 提问人） | `**工单** T20260101001 · **优先级** P1` |

状态词、图标与默认标题颜色的对应关系（颜色本身可在设置里改）：

| 状态 | `{{status}}` | `{{statusIcon}}` | `{{template}}` 默认值 |
| --- | --- | --- | --- |
| 执行中 | `处理中` | `⏳` | `blue` |
| 已完成 | `已完成` | `✅` | `green` |
| 部分结论 | `部分结论` | `⚠️` | `orange` |
| 失败 | `失败` | `❌` | `red` |
| 已停止 | `已停止` | `⏹` | `grey` |
| 排队中 | `排队中` | `🕒` | 执行中颜色（`blue`） |
| 等待确认 | `等待确认` | `🙋` | 执行中颜色（`blue`） |

占位符规则：

- 替换发生在**整个模板的所有字符串值里**，包括 `header`、`config.summary`，甚至 `body.elements` 里普通组件的 `content`。
- **未知占位符替换为空字符串**，不会报错。拼错的占位符会静默变没——设置页实时校验会给「提醒 · unknown-placeholder」。
- 占位符名字只能由字母、数字、下划线组成（匹配 `{{name}}` 里的 `\w+`），区分大小写。
- 只替换字符串**值**，不替换 JSON 的键名。
- `{{footer}}` 是**纯文本**。放进 markdown 元素里能正常显示，但不会有页脚区块那套灰色小字样式；想要灰色页脚请用 `footer` 区块（见下一节）。
- `{{ticket}}`、`{{progress}}`、`{{result}}` 这几个占位符只是把文本塞进你写的位置；它们**不会**带来「内容为空时删除元素」的行为。想让空内容整块消失，用对应的区块标记。

---

## 区块

区块标记写在 `body.elements` 的元素上：`"id": "<区块名>"`。插件渲染时会把整个元素替换成该区块的内容；内容为空（或相关开关关闭）时，整个元素被删除。共 7 个：

| 区块 | 应放的 tag | 替换语义 | 什么时候整个元素消失 | 受哪些设置影响 |
| --- | --- | --- | --- | --- |
| `activity` | `markdown` | 运行中状态行：正在思考 / 正在生成回复 / 当前工具调用及其描述（不含具体命令） | 本轮结束，或卡片不是运行中状态 | — |
| `ticket` | `markdown` | 工单信息行 markdown（工单号 · 优先级 · 来源 · 提问人） | 请求里没有工单字段 | — |
| `progress` | `markdown` | 步骤列表 markdown（每行一个步骤，保留最近 12 条）；行尾是调用描述，工具结果只进 `tools` 面板 | 没有步骤 | — |
| `thinking` | `collapsible_panel` | 思考摘要折叠面板 | 没有思考内容，或关闭「显示思考摘要面板」 | 显示思考摘要面板、保留的思考字符数、思考面板默认展开 |
| `tools` | `collapsible_panel` | 工具调用折叠面板；PTC 的 `run_code` 子调用会缩进列出 | 没有工具调用，或关闭「显示工具调用面板」 | 显示工具调用面板、保留的工具详情字符数、工具面板默认展开 |
| `result` | `markdown` | 结论区：运行中是流式正文，结束后是模型的原始回答（与 DSH 会话一致）；卡片独占结论才折叠代码块 | 没有内容 | 代码块折叠（仅卡片独占结论） |
| `footer` | `div` | 灰色页脚（`plain_text`）：本轮累计 token（↑输入 ↓输出）与缓存命中率 | 关闭「显示耗时与 token 页脚」，或页脚没有内容 | 显示耗时与 token 页脚 |

「替换语义」一列就是每个区块的作用范围：`activity` 是运行中卡片顶部那行「当前在做什么」，`ticket` 是工单信息行，`progress` 是执行步骤区，`thinking` / `tools` 是两个折叠面板，`result` 是结论区，`footer` 是底部页脚。

区块的规则：

- **标记写在 `body.elements` 里**（也可以写在元素嵌套的 `elements` 数组里）。写进 `columns`、`header` 等其他位置不会被替换。
- 标记本身**不会发给飞书**：命中的 `"id"` 会被插件消费掉；没命中的 `"id"` 会被映射成合法的 `element_id`（以字母开头、只含字母数字下划线、不超过 20 字符；不合法就丢弃；元素已经有 `element_id` 时不覆盖）。
- **同一个区块只放一次**。放两次会渲染两份，设置页实时校验会给「提醒 · duplicate-section」。
- **tag 要放对**：`activity`、`ticket`、`progress`、`result` 必须是 `markdown` 元素，否则插件写入的 markdown 内容会让飞书拒绝（校验器报 `section-tag` 错误）；`thinking`、`tools` 用 `collapsible_panel`；`footer` 用 `div`。
- **空区块整块消失**，不会留下空行。所以不要把卡片结构依赖在「一定存在」的区块上。
- 区块内容由插件生成，模板里该元素的 `content` 会被覆盖；`activity` / `ticket` / `progress` / `result` 元素上的其他属性会保留。
- `result` 区块默认是**一个** `markdown` 元素，内容就是模型回答的原文——卡片要和 DSH 会话说同一件事，所以代码块不拆面板、保持原样内联，阅读顺序不变。只有卡片独占结论（没有回答文本支撑，例如模板自己拼的结论）才会把**围栏代码块**拆成独立元素：一段正文一个 `markdown`，一个代码块一个默认折叠的 `collapsible_panel`（标题形如「💻 javascript · 12 行」，面板里是带语法高亮的代码块）。飞书卡片的 markdown 本身没有折叠语法，折叠只能靠折叠面板；设置里的「代码块折叠（仅卡片独占结论）」关掉后，这类结论也按普通 markdown 渲染。`{{result}}` **占位符**没有这个行为。折叠时插件的 `element_id` 统一编成 `result`、`result_2`、`result_code_1`…，模板里给 result 元素写的 `element_id` 会被覆盖。一张卡最多折叠 20 个代码块，超出的按普通 markdown 渲染。
- `thinking` / `tools` 折叠面板由插件规整成统一的 `collapsible_panel`：模板里的 `header`（如 `header.title`）、`border`、`padding` 等样式**会覆盖插件默认面板外观**，可以用来自定义标题和样式；**默认展开状态由设置项决定，模板里的 `expanded` 会被覆盖**（见下方「思考面板默认展开」）。
- `footer` 的 tag、字号（`notation`）和灰色由插件接管，模板不能改这两项。
- `footer` 里的用量是**本轮累计**：每完成一次模型调用就累加一次；`↑` 是输入侧合计（未缓存输入 + 缓存读 + 缓存写），`↓` 是输出；`缓存 N%` 是输入里命中缓存的比例，部分命中不会显示成 100%。
- 卡片体积超过 28KB 时，插件会按 **footer → thinking → tools → progress → activity** 的顺序丢弃内容，最后才从结论尾部往前截断（折叠的代码块也按这个顺序裁掉）。所以模板里的装饰元素别写得太占体积。

### 设置项与区块的关系

| 设置项（卡片 → 显示高级项） | 影响的区块 | 效果 |
| --- | --- | --- |
| 显示工具调用面板 | `tools` | 关闭后 `tools` 整块不渲染 |
| 显示思考摘要面板 | `thinking` | 关闭后 `thinking` 整块不渲染 |
| 显示耗时与 token 页脚 | `footer` | 关闭后 `footer` 整块不渲染 |
| 代码块折叠（仅卡片独占结论） | `result` | 只影响没有回答文本支撑的卡片独占结论；模型回答永远按原文内联 |
| 工具面板默认展开 | `tools` | 决定面板初始是否展开（覆盖模板里的 `expanded`） |
| 思考面板默认展开 | `thinking` | 决定面板初始是否展开（覆盖模板里的 `expanded`） |
| 保留的思考字符数 | `thinking` | 思考内容只保留末尾这么多字符 |
| 保留的工具详情字符数 | `tools` | 每条工具详情最多保留这么多字符 |
| 执行中 / 成功 / 部分结论 / 失败 / 停止标题颜色 | `{{template}}` | 决定 `{{template}}` 的输出值 |

---

## 内置模板

插件自带两个模板：`ticket`（默认）和 `minimal`。设置页「填入内置模板」填入的就是 `ticket` 的美化输出。

### ticket（默认）

卡片顶部是运行中状态行，然后是工单头、两个折叠面板、结论和灰色页脚。**注意它不含 `progress` 区块**——想显示步骤流需要自己加（见「加步骤流 progress」）。

```json
{
  "schema": "2.0",
  "config": {
    "update_multi": true,
    "streaming_mode": false,
    "width_mode": "fill",
    "summary": {
      "content": "{{title}}"
    }
  },
  "header": {
    "title": {
      "tag": "plain_text",
      "content": "{{title}}"
    },
    "subtitle": {
      "tag": "plain_text",
      "content": "{{subtitle}}"
    },
    "template": "{{template}}"
  },
  "body": {
    "elements": [
      {
        "tag": "markdown",
        "id": "activity",
        "content": ""
      },
      {
        "tag": "markdown",
        "id": "ticket",
        "content": ""
      },
      {
        "tag": "collapsible_panel",
        "id": "thinking",
        "expanded": false,
        "header": {
          "title": {
            "tag": "markdown",
            "content": "💭 思考摘要"
          }
        },
        "elements": []
      },
      {
        "tag": "collapsible_panel",
        "id": "tools",
        "expanded": false,
        "header": {
          "title": {
            "tag": "markdown",
            "content": "🔧 工具调用"
          }
        },
        "elements": []
      },
      {
        "tag": "markdown",
        "id": "result",
        "content": ""
      },
      {
        "tag": "div",
        "id": "footer",
        "text": {
          "tag": "plain_text",
          "content": "",
          "text_size": "notation",
          "text_color": "grey"
        }
      }
    ]
  }
}
```

### minimal

只留结论与页脚，适合消息量大的群：

```json
{
  "schema": "2.0",
  "config": {
    "update_multi": true,
    "width_mode": "fill",
    "summary": {
      "content": "{{title}}"
    }
  },
  "header": {
    "title": {
      "tag": "plain_text",
      "content": "{{title}}"
    },
    "subtitle": {
      "tag": "plain_text",
      "content": "{{subtitle}}"
    },
    "template": "{{template}}"
  },
  "body": {
    "elements": [
      {
        "tag": "markdown",
        "id": "result",
        "content": ""
      },
      {
        "tag": "div",
        "id": "footer",
        "text": {
          "tag": "plain_text",
          "content": "",
          "text_size": "notation",
          "text_color": "grey"
        }
      }
    ]
  }
}
```

---

## 常用改法 recipes

每个例子都是可以直接复制使用的合法 JSON。「整体模板」的例子可以整段粘贴进「内联模板 JSON」；「元素片段」的例子替换/插入到对应位置即可（用设置页「填入内置模板」先拿一份完整模板最省事）。

### 只留结论 + 页脚（极简卡）

把整个模板换成内置 `minimal`（也可以直接在「模板」字段填 `minimal`）：

```json
{
  "schema": "2.0",
  "config": {
    "update_multi": true,
    "width_mode": "fill",
    "summary": { "content": "{{title}}" }
  },
  "header": {
    "title": { "tag": "plain_text", "content": "{{title}}" },
    "subtitle": { "tag": "plain_text", "content": "{{subtitle}}" },
    "template": "{{template}}"
  },
  "body": {
    "elements": [
      { "tag": "markdown", "id": "result", "content": "" },
      {
        "tag": "div",
        "id": "footer",
        "text": { "tag": "plain_text", "content": "", "text_size": "notation", "text_color": "grey" }
      }
    ]
  }
}
```

### 加步骤流 progress

在 `body.elements` 里加一个元素（内置 `ticket` 本来没有 `progress`；建议放在 `thinking` 前面）：

```json
{ "tag": "markdown", "id": "progress", "content": "" }
```

### 结论里的代码块折叠 / 不折叠

**推荐做法：不动模板**。模型回答里的代码块始终按原文内联（与 DSH 会话一致），设置里的「代码块折叠（仅卡片独占结论）」只影响**没有回答文本支撑**的 `result` 区块；模板里用 `{{result}}` 占位符的地方永远是普通 markdown。

如果模板里写的是 `{{result}}` 而不是区块标记，代码块不会被折叠——占位符只是把文本塞进一个 markdown 元素。想要折叠，把那一行换成：

```json
{ "tag": "markdown", "id": "result", "content": "" }
```

### 思考面板默认展开

**推荐做法：不动模板**，打开 设置 → 飞书 Agent →「卡片」标签页 → 显示高级项 里的「思考面板默认展开」。工具面板同理，用「工具面板默认展开」。

当前实现里，展开状态由这两个设置项决定，模板元素上的 `expanded` 会被覆盖；下面只是 `thinking` 元素的样子（`expanded` 仅作示意，不生效）：

```json
{
  "tag": "collapsible_panel",
  "id": "thinking",
  "expanded": true,
  "header": { "title": { "tag": "markdown", "content": "💭 思考摘要" } },
  "elements": []
}
```

### 改折叠面板标题

把 `thinking`（或 `tools`）元素的 `header.title.content` 改掉即可，例如：

```json
{
  "tag": "collapsible_panel",
  "id": "thinking",
  "expanded": false,
  "header": {
    "title": { "tag": "markdown", "content": "🧠 我的排查思路" }
  },
  "elements": []
}
```

工具面板同理，把 `id` 换成 `tools`，标题改成 `🛠 执行过的工具`。

### 页脚移到别的 markdown 元素 / 去掉页脚

去掉页脚：从 `body.elements` 里删掉 `footer` 元素本身：

```json
{
  "tag": "div",
  "id": "footer",
  "text": { "tag": "plain_text", "content": "", "text_size": "notation", "text_color": "grey" }
}
```

把页脚文字放进 markdown：删掉上面的 `footer` 元素，在想要的位置加一个 `markdown` 元素，用 `{{footer}}` 占位符（纯文本，没有灰色小字样式）：

```json
{ "tag": "markdown", "content": "{{footer}}" }
```

### 加 hr 分割线与固定备注

在 `body.elements` 里插入（例如放在 `result` 之后、`footer` 之前）：

```json
[
  { "tag": "hr" },
  { "tag": "markdown", "content": "📌 固定备注：本卡片由飞书 Agent 自动生成，结论仅供参考。" }
]
```

`hr` 是卡片 2.0 自带的分割线组件；固定备注就是普通 `markdown` 元素，内容不会被插件替换。

### 标题颜色写死 vs 跟随状态

跟随状态（默认，推荐）：颜色取设置里五个状态颜色：

```json
{ "template": "{{template}}" }
```

写死成某个颜色（会失去「蓝 → 绿/橙/红」的状态提示），颜色必须来自枚举 `blue` / `wathet` / `turquoise` / `green` / `yellow` / `orange` / `red` / `carmine` / `violet` / `purple` / `indigo` / `grey` / `default`：

```json
{ "template": "purple" }
```

上面两个片段都是 `header` 的属性，替换 `header` 里对应的 `template` 行即可。

### 去掉工单头

从 `body.elements` 里删掉这个元素：

```json
{ "tag": "markdown", "id": "ticket", "content": "" }
```

非工单场景（普通问答群）很适合这样做：工单信息本来就提取不到内容，这个元素会被自动移除，删掉它只是让模板更干净。

---

## 校验与排错

### 设置页实时校验

「内联模板 JSON」编辑框下方会实时校验（输入非空时才出现）：

- 绿色 **「✓ 校验通过」**：JSON 合法，且没有违反卡片 2.0 的硬规则。后面跟着统计信息：字节数、元素数、区块数、占位符数。
- 黄色 **「提醒」**：不阻止保存，但建议处理，例如未知占位符、重复区块、体积接近上限。
- 红色 **「模板有错误」**：模板不会被正常使用，逐条列出 `错误代码 @ 位置：说明`（默认最多显示前 4 条，更多会提示还有多少条）。
- 编辑框为空时显示灰色提示：留空则使用上面的命名模板（`ticket` / `minimal`）。

实时校验覆盖的是本插件能可靠判断的规则。飞书对「未知属性」的完整校验只有真正发一张卡才知道，所以改完模板后**最好发一条测试消息确认**。

### 命令行校验

同一套校验器也可以在终端跑（适合先在编辑器里改文件、或放进 CI）。下面的命令要在**插件仓库目录**（或已安装的插件包目录）里执行；只是日常改设置页内联模板的话，用上面的实时校验就够：

```bash
# 用 npm 脚本（注意 -- 是 npm 传参分隔符）
npm run check:template -- my-card.json

# 等价于直接跑脚本
node tools/check-card-template.mjs my-card.json

# 从标准输入读取
node tools/check-card-template.mjs - < my-card.json

# 输出完整 JSON 报告，方便脚本处理
node tools/check-card-template.mjs my-card.json --json
```

退出码：

| 退出码 | 含义 |
| --- | --- |
| `0` | 校验通过（可能带提醒） |
| `1` | 校验失败（有错误） |
| `2` | 用法错误，或文件/标准输入读取失败 |

默认输出示例（直接校验内置 `ticket`）：

```text
模板校验通过（无错误）
字节数 778 / 30000 · 元素 5 · 区块 5（ticket、thinking、tools、result、footer） · 占位符 3（title、subtitle、template）
```

有错误时每条形如 `错误 [错误代码] 路径：说明`；有提醒时形如 `提醒 [错误代码] 路径：说明`。

`--json` 输出的报告结构：

```json
{
  "ok": true,
  "errors": [{ "code": "json-syntax", "message": "…", "path": "…" }],
  "warnings": [{ "code": "unknown-placeholder", "message": "…", "path": "…" }],
  "stats": {
    "bytes": 778,
    "elementCount": 5,
    "maxDepth": 1,
    "sections": ["ticket", "thinking", "tools", "result", "footer"],
    "duplicateSections": [],
    "placeholders": ["title", "subtitle", "template"],
    "unknownPlaceholders": []
  }
}
```

`stats.bytes` 按 UTF-8 字节数计算，和飞书的 30KB 上限口径一致。

### 常见失败模式

| 现象 | 校验器输出 / 日志 | 原因与修法 |
| --- | --- | --- |
| 飞书拒绝卡片、或卡片渲染异常 | 校验器不一定能发现 | 卡片 2.0 **对未知属性报错**。删掉 1.0 时代的字段和自造属性；`note` 组件已移除，页脚改成 `div` + `plain_text`。 |
| 校验报「note 已移除」 | 错误 `note-removed` | 把 `note` 元素换成 `div` + `plain_text`（`text_size: "notation"`、`text_color: "grey"`）。 |
| 区块位置上不显示或内容错乱 | 错误 `section-tag` | `activity` / `ticket` / `progress` / `result` 必须放在 `markdown` 元素上；`thinking` / `tools` 放 `collapsible_panel`；`footer` 放 `div`。 |
| 写了 `"id": "progress"` 但没生效 | 无报错 | 区块标记没放在 `body.elements`（或其嵌套 `elements`）里，比如写进了 `columns`；把它移到正文元素数组。 |
| 同一内容渲染了两份 | 提醒 `duplicate-section` | 同一区块标记只保留一处。 |
| 某个位置空了 / 文字消失 | 提醒 `unknown-placeholder` | 占位符拼错了。对照上面的 13 个占位符检查大小写和下划线。 |
| 保存后卡片没变化 | 日志 `card.templateInline is not valid JSON` | JSON 非法，Host 退回默认模板。检查尾逗号、注释、单引号、中文引号。 |
| 保存后卡片没变化（JSON 没问题） | — | ① 还没到下一轮消息（模板每轮解析）；② 内联模板非空，覆盖了「模板」字段里的命名模板；③ 忘了点「保存」或保存失败；④ 文件路径没解析到（相对路径应在 `$DSH_HOME/feishu-agent/` 下，且以 `.json` 结尾或包含 `/`）。 |
| 超过 30KB 被飞书拒绝 | 错误 `too-large`；临近上限时提醒 `size-close` | 精简元素/文本。插件在 28KB 时会先裁剪 footer → thinking → tools → progress → activity，最后截断结论正文。 |
| 元素太多 | 提醒 `element-count` | 单卡元素/组件总数上限 200，精简卡片结构。 |
| 嵌套太深 | 提醒 `depth` | 嵌套上限 5 层，减少容器套容器。 |
| `element_id` 报错 | 错误 `element-id` | `element_id` 必须以字母开头，只能包含字母、数字、下划线，且不超过 20 字符。 |
| 模板根不是对象 / 没有正文 | 错误 `not-object`、`body-elements` | 模板根必须是 JSON 对象；正文元素必须放在 `body.elements` 数组里。 |
| 面板不出现 | — | 面板没有内容、对应开关关闭，或模板里根本没用 `thinking` / `tools` 区块。 |
| 结论里的代码块没有折叠 | — | 这是预期行为：结论是模型回答原文，内联渲染与会话一致；只有卡片独占结论才会折叠。 |
| 标题颜色不对 | — | 写死了颜色，或设置里五个状态颜色被改过。用 `"{{template}}"` 才会跟随状态。 |

---

## 速查表

### 占位符（13）

`{{title}}`、`{{status}}`、`{{statusIcon}}`、`{{subtitle}}`、`{{template}}`、`{{model}}`、`{{workspace}}`、`{{sessionShort}}`、`{{elapsed}}`、`{{footer}}`、`{{result}}`、`{{progress}}`、`{{ticket}}`

规则：任意字符串内替换；未知占位符渲染为空；整个模板（含 `config.summary`）都会替换。

### 区块（6）

| 区块 | tag | 一句话 |
| --- | --- | --- |
| `ticket` | `markdown` | 工单信息行，没有工单字段就消失 |
| `progress` | `markdown` | 步骤列表，默认模板不含，需要时自己加 |
| `thinking` | `collapsible_panel` | 思考摘要折叠面板 |
| `tools` | `collapsible_panel` | 工具调用折叠面板（含 PTC 子调用） |
| `result` | `markdown` | 结论区 |
| `footer` | `div` | 灰色页脚 |

规则：写在 `body.elements` 里；标记会被替换掉；同一区块只放一次；空区块整块删除；辅助 `id` 会被映射成 `element_id`、不会原样发给飞书。

### 硬限制

| 项目 | 限制 | 超出时 |
| --- | --- | --- |
| 单卡 JSON 体积 | ≤ 30KB（30000 字节） | 错误 `too-large`；> 28KB 先提醒，插件渲染时会裁剪辅助内容 |
| 元素 + 组件数量 | ≤ 200 | 提醒 `element-count`，飞书可能拒绝渲染 |
| 嵌套层数 | ≤ 5 层 | 提醒 `depth` |
| `element_id` | 以字母开头，仅字母/数字/下划线，≤ 20 字符 | 错误 `element-id` |
| 标题颜色 | 13 个枚举值之一 | 飞书拒绝或渲染异常 |

### 相关设置项

卡片区（设置 → 飞书 Agent →「卡片」标签页 → 显示高级项）里除了模板，还有：显示工具调用面板、显示思考摘要面板、代码块折叠（仅卡片独占结论）、显示耗时与 token 页脚、工具面板默认展开、思考面板默认展开、保留的思考字符数、保留的工具详情字符数、最小更新间隔、五个状态标题颜色。它们决定卡片的刷新频率、对应区块是否出现、面板是否展开、内容保留多少，以及 `{{template}}` 取什么颜色值。

---

## 延伸阅读

- [《让 Agent 帮你写卡片模板》](./card-template-agent.md)——三种让 Agent 代写的方式、引导提示词全文、工作流与验收清单。
- [飞书开放平台：卡片 JSON 2.0 结构](https://open.feishu.cn/document/feishu-cards/card-json-v2-structure)——组件、属性与颜色的官方定义；本插件只在其上增加了占位符与区块标记两种扩展。

不想手写 JSON？可以按 [Agent 引导文档](./card-template-agent.md) 让 Agent 代写：设置页卡片区点「让 Agent 帮我写」，补充需求后把 Agent 产出的 JSON 粘贴回来保存即可。
