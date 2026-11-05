# dsh-feishu-agent

把飞书接进 DeepSeek Harness：私聊和群聊 @ 都能开一个会话，每条请求得到一张会实时更新的卡片。

## 它能做什么

| 能力 | 说明 |
| --- | --- |
| 长连接接入 | 用官方 SDK 的 WebSocket，不需要公网 IP、域名、反向代理，也不需要 Encrypt Key / Verification Token |
| 私聊会话 | 一个用户一个会话。发 `/new` 开新会话，上下文留在 DSH 的会话日志里 |
| 会话上下文 | 每轮把飞书会话事实（机器人、会话类型、会话名称/ID、话题、发送者 open_id）作为**提示词上下文**提供，不写进对话记录 |
| 群聊会话 | **话题群**里 @ 机器人会开一条新话题并把会话绑定到该话题，话题内后续 @ 沿用同一会话；普通群不支持话题，退化为引用回复并各自成会话 |
| 实时卡片 | 卡片先出现（蓝色 = 处理中），随执行推进就地更新：进度、可折叠的工具调用、可折叠的思考摘要、结论、灰色耗时/token 页脚 |
| 结果上色 | 模型在回复末尾给出结构化结论后，卡片头变成 绿/橙/红（成功 / 部分结论 / 失败），停止为灰色 |
| 会话级设置 | `/model`、`/thinking`、`/workspace`、`/preset`、`/verbose`、`/status`、`/stop`、`/new`、`/help` |
| 审批与反问 | 工具要授权时发一张可点击卡片；`ask_user_question` 的选项也能点。超时按拒绝处理 |
| 模板自定义 | 卡片就是一个飞书卡片 2.0 JSON，可用占位符与区块标记改写 |

## 权限：只用免审批的那几个

飞书开放平台的权限分等级，`level 1` 是普通权限（申请后直接生效），`level 2` 需要管理员审批。本插件只依赖 level 1：

| Scope | 用途 |
| --- | --- |
| `im:message` | 收发单聊/群聊消息（含回复、卡片消息） |
| `im:message:send_as_bot` | 以机器人身份发消息 |
| `im:message.p2p_msg:readonly` | 接收用户发给机器人的单聊消息 |
| `im:message.group_at_msg:readonly` | 接收群里 @ 机器人的消息 |
| `cardkit:card:write` | 创建与更新卡片实体（实时更新的关键） |
| `im:chat:readonly` | 读群信息（判断是否话题群） |

事件订阅：`im.message.receive_v1`、`card.action.trigger`。

**已知限制：新建的飞书会话可能要到 DSH 重启后才出现在侧边栏。** Host 侧数据是完整的（会话日志、工作区归属、投影都在），但浏览器端的会话列表对"不是由本窗口创建"的会话，只依赖 `api-session/added` 推送；该推送在当前版本没有把这类会话带进已打开的窗口，刷新也不一定补上，只有重新装载 Host 的列表快照才会出现。会话本身不受影响，后续消息照常续在原会话上。

**一个必须知道的限制：** `im:resource` 属于 level 2。没有它，机器人**无法下载用户发来的图片/文件**。本插件因此把附件处理做成可选：没开这个权限时，收到附件会明确告诉用户"需要 im:resource 权限，请改贴文本"，而不是静默丢消息或让整轮失败。

## 安装

```bash
# 从工作区检出安装（本地目录会被 link 进去）
dsh plugin --profile <profile> add /path/to/dsh-feishu-agent
```

或在 Harness 里用插件管理器安装这个目录。

安装后的配置入口有两个，内容相同：

- **设置 → 飞书 Agent**（左侧设置导航里的一级页面，推荐）
- 设置 → 插件 → 已安装 → `dsh-feishu-agent` → `feishu-agent` 行 → 配置

在里面填 App ID / App Secret，也可以改用 `FEISHU_APP_ID` / `FEISHU_APP_SECRET` 环境变量。

## 配置

全部配置都在插件配置页里，写回插件行自己的 `config`。要点：

- **连接**：App ID / Secret、域名（飞书 / Lark）、SDK 日志级别。
- **访问控制**：`open`（谁都能用）或 `allowlist`（只有列出的 open_id 与群）。群里默认只响应 @。
- **新会话默认值**：工作区、provider/model、思考强度、Agent Preset、空闲释放时间、最大并发会话、执行中收到消息的处理方式。Provider 与模型合并成一个下拉（按 Provider 分组，选中即同时记录两者）；思考强度的选项取自所选模型自己声明的档位；Preset 来自 Agent Preset 注册表。目录拿不到时这几项会退回文本框。
- **卡片**：两个折叠面板的开关与默认展开状态、保留字符数、最小更新间隔、五种状态的颜色、模板。
- **审批与提问**：是否转发、等待秒数。
- **附件**：是否落盘、目录、大小上限。

## 卡片模板

模板是一个飞书卡片 JSON 2.0 文档，支持两种标记：

1. **占位符**：任意字符串里的 `{{name}}` 会被替换。可用：`title`、`status`、`statusIcon`、`subtitle`、`template`、`model`、`workspace`、`sessionShort`、`elapsed`、`footer`、`result`、`progress`、`ticket`。未知占位符渲染为空。
2. **区块标记**：带 `"id": "<区块>"` 的元素会被替换成该区块的内容，内容为空时整个元素被移除。区块有六个：`ticket`、`progress`、`thinking`、`tools`、`result`、`footer`。

其余部分原样保留，所以自定义装饰、分栏、按钮都不受影响。

内置模板：`ticket`（默认，带工单头与两个折叠面板）、`minimal`（只有进度、结论、页脚）。

```json
{
  "schema": "2.0",
  "config": { "update_multi": true, "summary": { "content": "{{title}}" } },
  "header": {
    "title": { "tag": "plain_text", "content": "{{title}}" },
    "subtitle": { "tag": "plain_text", "content": "{{subtitle}}" },
    "template": "{{template}}"
  },
  "body": {
    "elements": [
      { "tag": "markdown", "id": "ticket", "content": "" },
      { "tag": "markdown", "id": "progress", "content": "" },
      { "tag": "collapsible_panel", "id": "thinking", "expanded": false,
        "header": { "title": { "tag": "markdown", "content": "💭 思考摘要" } }, "elements": [] },
      { "tag": "collapsible_panel", "id": "tools", "expanded": false,
        "header": { "title": { "tag": "markdown", "content": "🔧 工具调用" } }, "elements": [] },
      { "tag": "hr" },
      { "tag": "markdown", "id": "result", "content": "" },
      { "tag": "div", "id": "footer",
        "text": { "tag": "plain_text", "content": "", "text_size": "notation", "text_color": "grey" } }
    ]
  }
}
```

写卡片 2.0 时注意：**未知属性会报错**（1.0 是静默忽略），所以模板里的辅助 `id` 只会被插件映射成合法的 `element_id`，不会原样发出去。页脚用 `div` + `plain_text`（2.0 移除了 `note` 组件）。

## 结构化结论约定

插件会往系统提示里加一小节，让模型在回答末尾输出：

````text
```result
{"status":"success","summary":"一句话结论","advice":"可选的处理建议","evidence":["可选的关键证据"]}
```
````

`status` 取 `success` / `partial` / `failed`。插件把它从正文里摘掉、用于决定卡片颜色与结论区。模型没按约定输出时，卡片照常完成，只是按"已完成"处理。

## PTC 模式

如果给会话配了 PTC 类 Agent Preset，模型会通过 `run_code` 发起工具调用。插件读 `tool/ptc-dispatch-start` 与 `tool/ptc-dispatch` 事件，把这些子调用挂在父 `run_code` 下面缩进展示，所以在卡片上能看到 `run_code` 里到底跑了什么。

## 开发

```bash
npm test              # 110 个单测（含真实渲染设置页），无网络无真实飞书凭据
npm run build:client  # 重新打包设置页（改动 client/index.jsx 后）
npm run check         # 语法检查
```

目录：

```
index.js                 Host 半边：接线、命令、入站分发、生命周期
lib/config.js            Config schema 与密钥解析
lib/feishu/index.js      飞书 SDK 封装：长连接、消息、CardKit、事件规范化
lib/card/template.js     模板解析、区块渲染、卡片 2.0 规整、体积收敛
lib/card/renderer.js     TurnView（事件折叠）+ CardController（写入节流）
lib/session/registry.js  会话键、访问控制、绑定持久化
lib/session/manager.js   会话 → Agent 生命周期、卡片、模型/工作区切换
lib/approval/bridge.js   审批与反问的卡片桥
lib/commands.js          命令解析与文案
client/index.jsx         设置页（构建产物 client/client.js 一并提交）
```

## 已知边界

- 一个进程一个机器人（多应用需要多行插件配置，当前未做）。
- 飞书普通群不支持 `reply_in_thread`，那里只能引用回复原消息；话题群才能开话题。
- 附件下载需要 level 2 的 `im:resource`，默认不可用。
- 会话工作区在会话创建时固定，跑过一轮后想换目录要 `/new`。
