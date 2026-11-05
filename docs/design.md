# 设计说明

这份文档记录插件为什么长成这样：关键取舍、被验证过的平台约束、以及已知风险。实现细节看代码，这里只说"为什么"。

## 1. 为什么是独立插件，而不是复用 dsh-im

参考项目 `dsh-im` + `dsh-im-feishu` 的路子是把渠道适配器挂在统一 IM 核心上。评估后没有走这条路：

- `dsh-im` 的核心契约 `OutboundMessage` 只有 `text` / `buttons` / `attachments`，**表达不了"一张会被反复就地更新的卡片"**。要支持实时刷新的 CardKit 卡片，得穿透它的抽象，比自建更绕。
- `dsh-im-feishu` 的卡片能力止步于静态审批卡（`im.message.create` + `interactive`），没有 CardKit 实体、流式更新、折叠面板。
- 我们的会话语义（私聊按用户、群聊按话题）比 dsh-im 的 `chatId` 维度更细，硬塞进去要改它的会话映射。

代价是放弃 dsh-im 已有的审批/通知总线；收益是卡片与会话这两块能按需求做到位。

## 2. 权限预算：只花 level 1

飞书开放平台没有"免审"这个标签，真正的判定是权限等级：`level 1` 普通权限申请后直接生效，`level 2` 需要管理员审批。逐个核验过（`https://open.feishu.cn/api/tools/scope/list` 可查全部 1442 个 scope 的 level）后确定：

**level 1 可用**：`im:message`、`im:message:send_as_bot`、`im:message:update`、`im:message.p2p_msg:readonly`、`im:message.group_at_msg:readonly`、`im:chat`、`im:chat:readonly`、`cardkit:card:write`、`im:message.reactions:read`。

**level 2 不可用**（关键）：`im:resource`（上传/下载消息资源）、`im:chat.members:read`、`im:message.group_msg`、`contact:user.id:readonly`。

由此得出两个硬约束，且都体现在实现里：

1. **发不了文件**：`im:resource` 是 level 2，所以插件不做富媒体出站。所有输出走卡片与文本。
2. **下载不了附件**：同理。附件功能做成可选且"优雅降级"——收到图片/文件时明确告知缺少 `im:resource`，让用户改贴文本，而不是丢消息或让整轮失败。

`cardkit:card:write` 是 level 1，这是"实时卡片"能成立的前提；如果它是 level 2，整个设计就得退回静态卡片 + 文本增量。

## 3. 会话隔离：为什么私聊/话题/普通群走三条不同的键

飞书的会话维度比想象中复杂：

| 场景 | 键 | 理由 |
| --- | --- | --- |
| 私聊 | `p2p:<open_id>` | 需求是"一个用户一个会话"，与 `chat_id` 无关 |
| 群话题内 | `thread:<thread_id>` | 同一话题的后续 @ 必须落回同一会话 |
| 普通群新 @ | `root:<chat_id>:<message_id>` | 每条新 @ 开新会话；根消息是唯一可用锚点 |

`reply_in_thread` 只在**话题群**生效。私聊里用它会产生莫名其妙的"新话题"体验，普通群里直接不支持。所以回复路由按会话种类决定：私聊不开线程；话题内回复进线程；普通群只引用原消息。

## 4. 卡片：为什么是"一个 turn 一张卡 + 节流全量更新"

- **一个 turn 一张卡**：需求是"每条消息一张新卡片"，且进度卡与结论卡是同一实体，卡片头从蓝变绿/橙/红。用同一张卡就地改色，比"进度一张、结论一张"少一半消息噪音。
- **CardKit 实体 + 全量更新**：`cardkit.v1.card.update` 每次传完整卡片 JSON。局部更新（`batchUpdate` / `cardElement.content`）在流式打字上更省，但会引入"哪一段归谁管"的状态机；对 900ms 节流的进度卡来说，全量更新的体积远低于 30KB 上限，简单可靠优先。
- **节流合并**：CardKit 对单个卡片实体有频率限制。`CardController` 只保留最新状态、按间隔最多写一次、失败只上报不重试（重试风暴比卡片短暂过期更糟）。
- **体积收敛**：飞书单卡上限 30KB。`fitCard` 按"页脚 → 思考 → 工具 → 进度"的顺序丢弃，最后才截断结论正文——丢的是辅助信息，不是结论。

## 5. 结果上色：结构化结论块

卡片颜色需要知道"这轮到底是成功、部分成功还是失败"，而这个判断只有模型知道。方案是约定：模型在回答末尾输出

````text
```result
{"status":"success","summary":"…"}
```
````

插件解析后摘掉代码块（正文保持干净），用 `status` 决定颜色，用 `summary`/`advice`/`evidence` 填结论区。

考虑过另外两条路并否决：
- **只看 turn end reason**：区分不出"查完了但没定位到"这种情况。
- **让模型调一个上报工具**：最可控，但要改 Agent 的工具集，且模型忘记调时卡片会永远停在"完成"。

约定式的好处是零工具改动、失败可降级（没按约定输出就按"已完成"处理）。

## 6. 审批与反问：为什么必须判归属

`approval/request` 和 `user-questions/request` 都是 **waterfall**：返回结果就"认领"了请求，调 `next()` 才是交给其他 answerer。

这意味着**不能见请求就答**——那会把浏览器端会话的审批悄悄抢走。所以两个 handler 第一件事都是查"这个 session 是不是本插件管的会话"，不是就 `next()` 让出去。

超时一律**失败关闭**（`unavailable` / 拒绝），绝不把"没人回"当成"同意"。

## 7. 已核验的平台约束（实现依据）

来自官方文档与 SDK 源码：

- 卡片 2.0 必须显式写 `schema: "2.0"`；不写默认 1.0。
- 2.0 **对未知属性报错**（1.0 静默忽略）——这是最容易踩的坑。模板里的辅助 `id` 因此会被映射成合法 `element_id` 而不是原样发出去。
- `note` 组件在 2.0 已废弃，替代是 `div` + `plain_text` + `text_size: notation` + `text_color: grey`。
- `collapsible_panel` 默认折叠；`header` 必填；支持嵌套（受 5 层嵌套上限约束）。
- `header.template` 枚举：blue / wathet / turquoise / green / yellow / orange / red / carmine / violet / purple / indigo / grey / default。
- 单卡 JSON ≤ 30KB，元素+组件 ≤ 200，嵌套 ≤ 5 层，`element_id` ≤ 20 字符且字母开头。
- CardKit 更新要求 `sequence` 严格递增，`uuid` 幂等。
- 卡片的 `msg_type` 是 `interactive`，content 为 `{"type":"card","data":{"card_id":"…"}}`。
- 长连接不需要 Encrypt Key / Verification Token（那是 webhook 模式的要求）。
- `im.message.receive_v1` 带 `thread_id` / `root_id` / `mentions`；`card.action.trigger` 的 chat/message id 在 `context` 下。

## 8. 已知边界与未做

- **单机器人**：进程内一个飞书应用。多应用要多行配置 + 每行独立的会话命名空间，当前未做。
- **发不了文件**：受 `im:resource` 等级限制。
- **附件下载默认不可用**：同上。
- **工作区不可中途迁移**：DSH 会话的 `cwd` 在创建时固定，跑过一轮后 `/workspace` 会明确告诉你用 `/new`。
- **无单轮超时**：按需求没做（工单排查可能跑很久）。要停用 `/stop`。
- **卡片不流式打字**：用 900ms 全量更新代替 `cardElement.content` 的逐字效果。视觉上够用，且避免了流式状态机。
- **未做端到端真机验证**：本机没有可用的飞书应用凭据，所以"真实飞书租户里的收发、卡片渲染、按钮回调"没有实测。单测覆盖了 SDK 调用的形状（请求体、sequence 单调、reply_in_thread、回调归一化），但平台侧的真实响应未验证。
