![Quill Next · 续笔](assets/banner.svg)

<p align="center">
  <a href="https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1"><img src="assets/release.svg" alt="Preview alpha.1"></a>
  <a href="https://github.com/yugyq/dsh-composer-quill-next/actions/workflows/rewrite.yml"><img src="https://github.com/yugyq/dsh-composer-quill-next/actions/workflows/rewrite.yml/badge.svg?branch=rewrite" alt="Quill Next CI"></a>
  <a href="../LICENSE"><img src="assets/license.svg" alt="MIT"></a>
  <a href="https://afdian.com/a/yugyq"><img src="assets/afdian.svg" alt="爱发电 · 支持续笔"></a>
</p>

<p align="center">
  <a href="https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1"><strong>下载预发布版</strong></a>　·　<a href="../README.zh.md">完整指南</a>　·　<a href="https://github.com/yugyq/dsh-composer-quill-next/issues/new/choose">反馈问题</a>　·　<a href="README.en.md">English</a>
</p>

## 续笔 · 按 Tab，把下一句放进草稿

DeepSeek Harness 回复后，续笔会根据对话，在空输入框里用灰字给出下一条消息的建议。按 <kbd>Tab</kbd> 采纳，或直接打字写自己的回复。**采纳不会自动发送。**

[首次试用](#第一次试用与回退) · [旧版对比](#旧版和-next-怎么选) · [开发计划](#开发计划) · [旧版功能调研](https://github.com/yugyq/dsh-composer-quill-next/issues/new?template=quill-survey.yml)

![交互示意：按 Tab 将灰色建议「下一步请补充验收计划和回退步骤。」填入草稿，等待编辑或发送。](assets/demo-zh.svg)

<details>
<summary>查看真实桌面截图 · 采纳前后</summary>

Windows 11 · DSH 0.4.1-alpha.1 · 续笔 alpha.1。演示使用本地模拟回复，点击截图查看原图。

| ① 空输入框显示灰字 | ② 按 Tab 填入草稿 |
| :--- | :--- |
| [![灰色建议和浅色发送按钮](assets/suggestion.png)](assets/suggestion.png) | [![可编辑的草稿，尚未发送](assets/accepted.png)](assets/accepted.png) |

</details>

> [!IMPORTANT]
> **自动预测默认开启，可能额外计费。** 即使只打开历史会话，DSH 也可能将模型可见的上下文和附件发给供应商。可在插件设置中关闭「自动预测下一条消息」。[查看数据范围和费用说明](../README.zh.md#启用前须知)

## 安装试用

1. **先停用旧版续笔。** 公开试用版 `alpha.1` 无法确认旧版状态时仍可能预测。新版不迁移旧版设置或统计。
2. 在 [v1.0.0-alpha.1 发布页](https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1) 下载 `dsh-composer-quill-next-1.0.0-alpha.1.tgz` 和 `SHA256SUMS`，核对摘要。源码压缩包不能直接安装。
3. 在 DSH 的 **插件管理 → 添加插件** 中粘贴已核验的 `.tgz` 完整路径（不带引号），点击「安装」。确认插件名和版本后点击「立即启用」。请保留安装包，安装时可能联网下载依赖。

<details>
<summary>如何在 Windows 上核对安装包？</summary>

在下载目录打开 PowerShell，运行以下命令。对照发布页的 SHA256SUMS，忽略字母大小写。如果摘要不同，请勿安装。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\dsh-composer-quill-next-1.0.0-alpha.1.tgz'
```

**SHA-256 · v1.0.0-alpha.1**<br>
`570eeca068fe7bc6ee7b2639ef793cb50af92d0a0c59fd7191a6d5243a7583bd`

</details>

## 第一次试用与回退

1. 在「Quill Next · 续笔 → 设置」确认「自动预测下一条消息」已开启。新建不含私人信息的会话。主对话和预测都可能计费。
2. 试着发送「请列出商品清单的三个字段，等我确认后再给两行示例。」回复结束后保持输入框为空。看到灰字时按 **Tab**，确认文字留在草稿中且没有发送，再按 **Ctrl+Z** 撤销。
3. **没有灰字？** 先保存草稿，再检查输入框是否有文字、引用或附件，并确认旧版已停用。模型也可能主动留空。再次尝试前可查看「用量与费用明细」，费用未知也可能已计费。

<details>
<summary>想切回旧版续笔？</summary>

关闭自动预测，等进行中的请求结束，停用 Next。保存草稿，记下尚未发送的本地附件。完全退出并重新打开 DSH，只启用旧版。核对草稿，重新添加缺失的附件。两版的数据都可以保留。

</details>

## 键盘操作

| 想做什么 | 怎么做 |
| --- | --- |
| 接到草稿里 | 聚焦空输入框，按 <kbd>Tab</kbd> 或 <kbd>→</kbd> |
| 拒绝这条建议 | <kbd>Esc</kbd> |
| 撤销刚才的采纳 | <kbd>Ctrl</kbd> + <kbd>Z</kbd> |
| 自己写一句 | 直接打字或添加附件。清空后，有效建议会重新出现 |

## 旧版和 Next 怎么选

**只想在回复后接着问？** 可以试用 Next。**经常先写半句，或只允许手动请求？** 建议先留在旧版。两者独立安装，切换时先停用正在用的那一个。

| 使用场景 | [旧版 Quill 0.35.16](https://github.com/yugyq/dsh-composer-quill/blob/v0.35.16/README.zh.md) | Next 公开版 alpha.1 |
| --- | --- | --- |
| 空输入框里的下一句话 | 支持，可切换多条候选 | 一次显示一条 |
| 已经写了半句 | 可补写、整段改写 | 隐藏建议，不提交未发送的草稿正文 |
| 重用本会话发过的话 | 匹配开头后可本地补齐 | 无历史补齐 |
| 只在按键时调用模型 | 可选「仅手动」 | 可关闭自动预测，关闭后没有单次请求按钮或快捷键 |
| 预测用哪个模型 | 可单独指定 | 沿用最近一次有效主请求的模型 |
| 按 <kbd>→</kbd> | 有多条候选时切换 | **直接采纳到草稿** |

**[哪一项最影响你换用 Next？](https://github.com/yugyq/dsh-composer-quill-next/issues/new?template=quill-survey.yml)** 三个单选，场景说明选填。也欢迎选「保持现状」。回答会以 GitHub Issue 公开，请勿粘贴真实对话。

## 开发计划

[跟踪 alpha.2 验收](https://github.com/yugyq/dsh-composer-quill-next/milestone/1) · [更新记录](../CHANGELOG.md) · [参与贡献](../CONTRIBUTING.md) · [私密报告漏洞](../SECURITY.md)

**公开下载仍为 alpha.1。** 未发布的 alpha.2 候选包已在 Windows、DSH 0.4.1-alpha.1 上完成单窗口重启与旧版回退检查。小规模真实模型试验使用合成对话并过滤了上下文。多窗口、在线安装和账单核对仍待验证。

| 阶段 | 要解决的问题 | 完成标准 |
| --- | --- | --- |
| 现在 · 验收 alpha.2 | 旧版状态不明时暂停预测，设置页区分查询失败与已暂停 | 在同一候选包上检查重启、多窗口、旧版共存及回退。确认不会重复请求或误写草稿 |
| 接下来 · 评估能否推荐 | 打开历史会话、切换模型或停止任务会产生哪些请求和费用？ | 核对实际请求和账单，公布实测平台、费用边界与回退步骤 |
| 调研中 · 旧版能力 | 哪些缺口让人无法迁移？ | 按真实使用场景和迁移影响选一项小范围验证，或继续专注空框预测 |

目前没有旧版停用日期。涉及将未发送草稿交给模型的功能，需要单独评估隐私和授权。调研选项不代表已安排开发。

## 常见问题

<details>
<summary>为什么我输入一半时没有补全？</summary>

续笔预测的是下一条完整消息。已有文字、附件或引用时，建议会隐藏。输入框为空也可能没有建议，例如模型判断不需要追问、找不到最近一次有效模型请求，或这个上下文的建议已被拒绝。

</details>

<details>
<summary>如何关闭？会影响已发出的请求吗？</summary>

进入 DSH 插件管理，打开「Quill Next · 续笔」的设置，关闭「自动预测下一条消息」。切走会话不能保证取消请求，已经发出的请求仍可能计费。做测验前建议先关闭，以免提前看到答案。

</details>

<details>
<summary>开发分支和下载版有什么区别？</summary>

开发分支在无法确认旧版状态时会暂停预测，并区分后台暂停和设置页读取失败。这项保护尚未包含在公开的 alpha.1 中。请以发布页提供的版本为准。

</details>

[提交反馈](https://github.com/yugyq/dsh-composer-quill-next/issues/new/choose) 时请附上 DSH 和插件版本、操作步骤及脱敏后的现象。请勿公开密钥、私有对话或账单。

## 支持续笔

我是 yugyq，Quill Next 的开发者。这是我的爱发电主页：[https://afdian.com/a/yugyq](https://afdian.com/a/yugyq)。

如果续笔帮你少打了几行字，欢迎自愿赞助。赞助将用于 AI 开发工具、模型测试和 DSH 兼容性维护。续笔免费开源，所有功能都无需赞助。分享使用体验、报告问题也很有帮助。

[集成测试](../integration/README.md) · [预测评估](../evaluation/README.md) · [候选包验收](../RELEASE.md) · [MIT 许可证](../LICENSE)
