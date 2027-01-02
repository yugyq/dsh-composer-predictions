# 更新记录 · Changelog

[下载发布包 · Releases](https://github.com/yugyq/dsh-composer-quill-next/releases) · [候选验收 · Milestone](https://github.com/yugyq/dsh-composer-quill-next/milestone/1)

## 未发布 · Unreleased

- 首次使用时先选择预测范围。预选仅新回复，关闭引导会停用自动预测。有使用记录的旧安装沿用原设置。
- 本地统计按触发来源展示调用、采纳及已知费用。五项分享偏好可全选或逐项调整，默认全关。仅保存本地意向，不上传统计，未来联网需重新同意。
- First-time setup pauses predictions until you choose a scope. New replies only is preselected. Closing setup disables predictions. Existing installations with usage history keep their settings.
- Local statistics now show calls, acceptances and known cost estimates by trigger. All five sharing preferences start unchecked, with optional bulk selection. No statistics are uploaded. Future sharing requires fresh consent.

## [v1.1.0](https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.1.0) · 2027-01-01

- 可选「仅新回复后预测」，默认关闭。开启后浏览历史只恢复已有建议。降回 1.0.0 前请关闭自动预测，旧版会忽略该选项。
- 设置页新增最近任务、输入前到达率、耗时分布和采纳后的提交对比。新增指标独立保存在本地。
- 修正发送后旧建议重现、快速采纳和撤回排队消息的统计。Esc 交还 DSH。预测解析允许额外 JSON 字段。

- **Predict only after new replies** is opt-in. Browsing history then only restores cached suggestions. Turn predictions off before downgrading to 1.0.0, which ignores this option.
- Settings show the latest task, arrival before typing, latency and submission comparisons. Additional counters are stored separately on the same device.
- Fixed stale suggestions after sending and counts for quick acceptance and cancelled queue entries. Esc is left to DSH. The parser accepts extra JSON fields.

## v1.0.0

- 首个正式版。仅在空输入框建议下一条消息，仍在开发。需要补写、改写、多候选或仅手动请求时，建议继续使用旧版。
- First stable version. Next suggests a single follow-up in an empty composer. Keep legacy Quill for partial drafts, rewriting, multiple suggestions or manual requests.

- 无法确认旧版续笔是否启用时，Next 暂停预测。设置页会区分后台暂停与读取状态失败。公开的 alpha.1 仍需手动确认旧版已停用。
- Next pauses when it cannot verify legacy Quill status. Settings distinguish a paused host from a failed status query. On alpha.1, check that legacy Quill is disabled yourself.

[查看与 alpha.1 的差异 · Compare](https://github.com/yugyq/dsh-composer-quill-next/compare/v1.0.0-alpha.1...v1.0.0)

## [v1.0.0-alpha.1](https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1) · 预发布 / Prerelease

- 在空输入框显示下一条消息建议。Tab 或 → 将建议填入草稿，Esc 拒绝。是否发送由你决定。
- 自动预测默认开启。打开历史会话也可能发起额外收费请求。启用前阅读[数据与费用说明](README.zh.md#启用前须知)。
- 独立安装，保留旧版设置和统计。切换前先停用另一版。
- Suggestions appear in the empty composer. Tab or → fills the draft, Esc dismisses. You decide when to send.
- Automatic predictions are enabled by default. Opening history can incur charges. Review [data and costs](README.md#before-enabling).
- Installs separately and leaves legacy settings and statistics in place. Disable the other plugin before switching.
