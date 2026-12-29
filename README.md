# Quill Next

[简体中文](README.zh.md)

Development build for DSH 0.4.0-rc.1. The release candidate still needs Windows desktop acceptance testing.

**Predictions can reveal quiz answers.** To practice without hints, turn off automatic predictions in the plugin settings before starting a quiz. Suggestions are never sent automatically.

## Installation

1. Download the dsh-composer-quill-next .tgz and checksum from [GitHub Releases](https://github.com/yugyq/dsh-composer-quill-next/releases) when published. Source archives omit compiled files.
2. Compare the published SHA-256 with `Get-FileHash -Algorithm SHA256 -LiteralPath '.\dsh-composer-quill-next-1.0.0-alpha.1.tgz'` in PowerShell, using the actual downloaded filename.
3. In DSH, use Plugins → Add plugin to select the verified local .tgz. Check the package name and version and review costs before enabling. Avoid enabling multiple suggestion plugins together.

## Before enabling

**Fresh installation.** Quill Next starts with its own settings and statistics. It does not import other plugins’ data. Leaving a conversation may allow an already sent request to finish, incur charges and cache a suggestion.

Predictions are on by default. Opening an old conversation, restoring a window, restarting, re-enabling predictions, or stopping a task can send existing context to the model and incur charges without a new message. Normal completion can trigger immediately. Other eligible states require 500 ms of continuous availability. Visiting several conversations can trigger separate calls. DSH may retry or fail over, and cancelled requests can still incur charges.

Predictions reuse the provider, model and reasoning effort from the last confirmed main request. A pending selection does not take effect until the next main request. New predictions require a request completed less than four hours ago. Existing suggestions remain available. If the route cannot be verified, prediction is skipped. Each task has a 10-second budget and a 1024-token output limit. Suggestions are limited to 240 Unicode code points. Cache hits are not guaranteed. Depending on the model and DSH, requests can include model-visible messages, system and project instructions, environment, summaries, past reasoning, tool definitions and results, attachments and prediction instructions. DSH may read, convert and upload attachments. Request extensions may include logs, identifiers or plugin inventories. Host failover may send this data to a different provider. Check the provider's policy first.

The plugin does not send unsent draft text to the Host, execute suggested tools or write predictions to the conversation. Plugin diagnostics use fixed messages. The plugin uploads no telemetry. DSH and providers have separate data handling practices.

## Usage and controls

Open Quill Next in the DSH plugin manager and open its component configuration. Turn off **Predict the next message** to stop predictions, or disable the plugin. The plugin does not manage credentials.

With an empty focused composer, Tab or Right Arrow accepts without sending. Use Ctrl+Z for native undo. Typing or attaching a file hides the suggestion until cleared. Escape dismisses it.

Predictions pause when DSH reports legacy Quill enabled and are checked again when it is disabled. If detection is unavailable, avoid enabling both. No Quill files, settings or links are modified.

The plugin stores the latest valid result and deduplication state per conversation and aggregate statistics locally through DSH. Dismissals and explicit empty results suppress further predictions for that context. A temporary failure requires a new trigger after a 60-second cooldown. Reopening or accepting the same result again does not inflate counts.

Usage and cost details split known output tokens into successful tasks (including null), failures and unclassified usage (including historical data and cancellations). Protocol failures count once by first detected cause. Only explicit output-limit events count as truncation, with a subset for caps lowered by DSH. Past failures remain unclassified. Diagnostics store aggregate counts only.

Disabling predictions retains the cache. Clearing the cache cancels tasks but keeps dismissals, empty results, protocol failures and cooldowns. It does not trigger a new call. Resetting statistics only affects new tasks. A DSH storage change triggers cleanup only when DSH confirms that the conversation is gone. If loading fails or the snapshot format is unknown, the plugin leaves the original file intact and works in memory. After restart, records may be lost, calls repeated or stale suggestions restored.

## Usage and estimates

Known input includes uncached tokens, cache reads and writes. The hit rate divides total reads by total input across tasks with complete breakdowns. Usage and pricing coverage divide tasks with reported usage and fully priced tasks respectively by all started tasks. Failed or cancelled calls may incur charges. Unknown cost does not imply free usage.

No compatible DSH or third-party quote service has been verified for this version. Built-in estimates apply only to verified official DeepSeek routes. Account estimates use public API rates. Check your actual bill. Pricing uses Beijing time at dispatch. Missing rates, unpriced cache writes or an unavailable required holiday calendar leave costs unknown. Totals retain historical rates.

Pricing and holiday references checked on 2026-12-29 include [DeepSeek](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) · [2026](https://www.beijing.gov.cn/zhengce/zhengcefagui/202511/t20251104_4258873.html) · [2027](https://www.forestry.gov.cn/lyj/1/szxx/20261105/695102.html).

## Development

Use Node.js 24 and pnpm 11. Run pnpm install --frozen-lockfile and then node scripts/offline.mjs --ui for isolated checks and build. See integration/README.md in the source tree for controlled testing requirements.

## License

[MIT](LICENSE) © 2026 yugyq
