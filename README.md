# Quill Next

[简体中文](README.zh.md)

Quill Next suggests one follow-up in the empty DeepSeek Harness composer. Tab fills your draft. You decide when to send.

**In the published 1.1.0 release, predictions are enabled by default and may incur charges, even when opening history.** Disable legacy Quill before switching. Next pauses if legacy status is unclear. Next is still evolving and lacks partial draft completion, rewriting and manual requests. Disable predictions before a quiz to avoid seeing answers.

## Installation

1. Check [GitHub Releases](https://github.com/yugyq/dsh-composer-quill-next/releases) for published versions. Download the matching `.tgz` and `SHA256SUMS`. Source archives omit compiled files. Keep the package in a permanent folder.
2. In PowerShell, run `Get-FileHash -Algorithm SHA256 -LiteralPath '.\dsh-composer-quill-next-1.1.0.tgz'` using the actual filename. Stop if the digest differs.
3. In DSH **Plugins → Add plugin**, paste the full path without quotes. Install, check the package and version, then enable. Local tarballs may still need network access for dependencies.
4. To install from [npm](https://www.npmjs.com/package/dsh-composer-quill-next/v/1.1.0), enter `dsh-composer-quill-next@1.1.0` in Add plugin. In the plugin market check the author, repository and version before installing. If absent, use the verified local package.

To switch back, turn predictions off, let pending tasks finish, disable Next, save drafts and note attachments. Restart DSH, enable only legacy Quill and check drafts and attachments. The plugins keep separate settings.

## Before enabling

**Prediction quality depends heavily on the model.** Next pairs a relatively open-ended instruction with potentially long conversation history. The model has to track which constraints still apply. Provider cache hits can reduce input cost, but a prediction is still a separate request. [How it works, costs and privacy](https://github.com/yugyq/dsh-composer-quill-next/blob/rewrite/docs/prediction.md)

**First run in the development build (unreleased).** Predictions pause until an owner with write access completes setup in a focused window. The guide suggests new replies only. You can include history or disable predictions. Esc or × on first run disables predictions and clears all sharing choices. Existing installations with prior usage keep their settings. An upgrade without detectable usage may also see the guide.

Reopen **Getting started and sharing preferences** in plugin settings. Activity, results, timing, compatibility and usage ranges are all unchecked initially. Choices stay local and do not affect local statistics. No reports are sent. Any future upload requires fresh consent. Closing a reopened guide discards edits. Recheck settings after a failed save. Turn predictions off before reverting to 1.1.0, which does not recognize the setup flag.

**Fresh installation.** Quill Next starts with its own settings and statistics. It does not import other plugins’ data. Leaving a conversation may allow an already sent request to finish, incur charges and cache a suggestion.

When predictions on history are allowed, opening an old conversation, restoring a window, restarting, re-enabling predictions, or stopping a task can send existing context to the model and incur charges without a new message. Normal completion can trigger immediately. Other eligible states require 500 ms of continuous availability. Visiting several conversations can trigger separate calls. DSH may retry or fail over, and cancelled requests can still incur charges.

**Predict only after new replies** is optional in 1.1.0 and off by default. Leave automatic prediction on and enable this option in Settings. A new prediction requires a normal turn completion with a model reply in that turn and an eligible empty composer in at least one visible window. Browsing history, restarting, re-enabling or stopping generation only restores valid cached suggestions. Clearing a draft or returning later won't trigger a missed prediction. Requests already sent may still incur charges.

**Turn off automatic prediction before downgrading to Next 1.0.0.** That version ignores the new replies-only setting and can charge for opening history when automatic prediction is on. Version 1.1.0 keeps the 1.0.0 cache and usage format. Timing, submission comparisons and their deduplication data are stored separately on the same device. Version 1.0.0 does not update these metrics. Resetting usage prevents old metrics from returning after an upgrade.

Predictions reuse the provider, model and reasoning effort from the last confirmed main request. A pending selection does not take effect until the next main request. New predictions require a request completed less than 24 hours ago. Existing suggestions remain available. If the route cannot be verified, prediction is skipped. Each task has a 10-second budget and a 4096-token output limit. Suggestions are limited to 240 Unicode code points. Cache hits are not guaranteed. Depending on the model and DSH, requests can include model-visible messages, system and project instructions, environment, summaries, past reasoning, tool definitions and results, attachments and prediction instructions. DSH may read, convert and upload attachments. Request extensions may include logs, identifiers or plugin inventories. Host failover may send this data to a different provider. Check the provider's policy first.

The plugin does not send unsent draft text to the Host, execute suggested tools or write predictions to the conversation. Plugin diagnostics use fixed messages. The plugin uploads no telemetry. DSH and providers have separate data handling practices.

## Usage and controls

Open Quill Next in the DSH plugin manager and select **Settings**. Turn off **Predict the next message** to stop predictions, or disable the plugin. The plugin does not manage credentials.

With an empty focused composer, Tab or Right Arrow accepts without sending. Use Ctrl+Z for native undo. Typing or attaching a file hides the suggestion until cleared. During sending or while a message is queued, suggestions stay hidden. They return only after the host confirms a valid result. Ignore a suggestion by typing normally. Esc stays available to DSH.

Predictions run only when Next can reliably confirm that legacy Quill is not enabled. When legacy Quill is explicitly enabled, Next pauses and shows a conflict notice in Settings, then rechecks after Quill is disabled. When the Host cannot confirm legacy status (for example, the Loader service is unavailable, the query fails or the switch is unclear), Next also pauses and shows a separate notice. Check DSH plugin state or reopen DSH and this settings page; Next resumes automatically once legacy Quill is confirmed disabled. This protection is not included in the published v1.0.0-alpha.1 release; when using that version, still confirm that legacy Quill is disabled. If the settings page cannot read Host status, it reports that it cannot confirm whether predictions are paused; this does not mean the Host is paused, so reopen Settings to check again. No Quill files, settings or links are modified.

In Usage, expand [Prediction timing and latest task](https://github.com/yugyq/dsh-composer-quill-next/blob/rewrite/docs/prediction.md#prediction-timing-and-latest-task) to see the last task across chats, arrivals before typing, unseen suggestions and latency.

The plugin stores the latest valid result and deduplication state per conversation and aggregate statistics locally through DSH. Explicit empty results suppress further predictions for that context. A temporary failure requires a new trigger after a 60-second cooldown. Reopening or accepting the same result again does not inflate counts.

On the tested Windows DSH 0.4.1-alpha.1 environment, stopping generation triggers a fresh eligibility check. If no verifiable assistant reply exists (for example, stopping before the first token), no prediction may appear. Other versions and platforms have not been verified.

In controlled acceptance on Windows DSH 0.4.1-alpha.1, two consecutive automatic main requests for the same goal produced no additional Next prediction request, and no prediction was shown while the second round waited. Clearing the goal produced no third automatic main request; the next human message triggered a new eligibility check and restored prediction in that test. UI sampling did not cover the entire interval between rounds, so a very brief transient display cannot be ruled out; eligibility also depends on Host state, so behavior may differ across active states and a human message is not guaranteed to produce a prediction.

The development build tracks new replies and other triggers separately from upgrade onward. Model calls may differ from billed requests. Disconnection means the last client unsubscribed from a chat, including navigation or connection loss. Restoring cached suggestions adds no calls. Statistics stay local. No sharing service is enabled.

Usage and cost details split known output tokens into successful tasks (including null), failures and unclassified usage (including historical data and cancellations). Protocol failures count once by first detected cause. Only explicit output-limit events count as truncation, with a subset for caps lowered by DSH. Past failures remain unclassified. Diagnostics store aggregate counts only.

Disabling predictions retains the cache. Clearing the cache cancels tasks but keeps empty results, protocol failures and cooldowns. It does not trigger a new call. Resetting statistics only affects new tasks. A DSH storage change triggers cleanup only when DSH confirms that the conversation is gone. If loading fails or the snapshot format is unknown, the plugin leaves the original file intact and works in memory. After restart, records may be lost, calls repeated or stale suggestions restored.

On the tested Windows DSH 0.4.1-alpha.1 environment, an ordinary restart restores draft text and file references, but unsent local attachments do not survive. Other versions and platforms have not been verified. Before a full exit, save or note files that still need to be attached, then re-add and verify them after restart. Do not send a draft just to preserve an attachment.

## Usage and estimates

Known input includes uncached tokens, cache reads and writes. The hit rate divides total reads by total input across tasks with complete breakdowns. Usage and pricing coverage divide tasks with reported usage and fully priced tasks respectively by all started tasks. Failed or cancelled calls may incur charges. Unknown cost does not imply free usage.

No compatible DSH or third-party quote service has been verified for this version. Built-in estimates apply only to verified official DeepSeek routes. Account estimates use public API rates. Check your actual bill. Pricing uses Beijing time at dispatch. Missing rates, unpriced cache writes or an unavailable required holiday calendar leave costs unknown. Totals retain historical rates.

Pricing and holiday references checked on 2026-12-29 include [DeepSeek](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) · [2026](https://www.beijing.gov.cn/zhengce/zhengcefagui/202511/t20251104_4258873.html) · [2027](https://www.forestry.gov.cn/lyj/1/szxx/20261105/695102.html).

## Development

Use Node.js 24 and pnpm 11. Run pnpm install --frozen-lockfile and then node scripts/offline.mjs --ui for isolated checks and build. See integration/README.md in the source tree for controlled testing requirements.

## License

[MIT](LICENSE) © 2026 yugyq
