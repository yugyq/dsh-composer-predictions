![Quill Next · 续笔](assets/banner.svg)

<p align="center">
  <a href="https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1"><img src="assets/release.svg" alt="Preview alpha.1"></a>
  <a href="https://github.com/yugyq/dsh-composer-quill-next/actions/workflows/rewrite.yml"><img src="https://github.com/yugyq/dsh-composer-quill-next/actions/workflows/rewrite.yml/badge.svg?branch=rewrite" alt="Quill Next CI"></a>
  <a href="../LICENSE"><img src="assets/license.svg" alt="MIT"></a>
</p>

<p align="center">
  <a href="https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1"><strong>下载预发布版</strong></a>　·　<a href="../README.zh.md">完整指南</a>　·　<a href="https://github.com/yugyq/dsh-composer-quill-next/issues/new/choose">反馈问题</a>　·　<a href="README.en.md">English</a>
</p>

## 续笔 · 按 Tab，把下一句放进草稿

DeepSeek Harness 回复后，续笔会根据对话，在空输入框里用灰字给出下一条消息的建议。按 <kbd>Tab</kbd> 采纳，或直接打字写自己的回复。**采纳不会自动发送。**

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
3. 在 DSH 的 **插件管理 → 添加插件** 中选中已核验的 `.tgz`，确认插件名和版本后启用。

<details>
<summary>如何在 Windows 上核对安装包？</summary>

在下载目录打开 PowerShell，运行以下命令。对照发布页的 SHA256SUMS，忽略字母大小写。如果摘要不同，请勿安装。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\dsh-composer-quill-next-1.0.0-alpha.1.tgz'
```

**SHA-256 · v1.0.0-alpha.1**<br>
`570eeca068fe7bc6ee7b2639ef793cb50af92d0a0c59fd7191a6d5243a7583bd`

</details>

## 键盘操作

| 想做什么 | 怎么做 |
| --- | --- |
| 接到草稿里 | 聚焦空输入框，按 <kbd>Tab</kbd> 或 <kbd>→</kbd> |
| 拒绝这条建议 | <kbd>Esc</kbd> |
| 撤销刚才的采纳 | <kbd>Ctrl</kbd> + <kbd>Z</kbd> |
| 自己写一句 | 直接打字或添加附件。清空后，有效建议会重新出现 |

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

[集成测试](../integration/README.md) · [预测评估](../evaluation/README.md) · [候选包验收](../RELEASE.md) · [MIT 许可证](../LICENSE)
