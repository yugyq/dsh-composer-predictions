# Composer Predictions

[简体中文](README.zh.md)

Development build for DSH 0.4.0-rc.1. The release candidate still needs Windows desktop acceptance testing.

**Predictions can reveal quiz answers.** To practice without hints, turn off automatic predictions in the plugin settings before starting a quiz. Suggestions are never sent automatically.

## Before enabling

Predictions are on by default. Opening an old conversation, restoring a window, restarting, re-enabling predictions, or stopping a task can send existing context to the model and incur charges without a new message. Normal completion can trigger immediately. Other eligible states require 500 ms of continuous availability. Visiting several conversations can trigger separate calls. DSH may retry or fail over, and cancelled requests can still incur charges.

The default model follows the conversation. Depending on the model and DSH, requests can include model-visible messages, system and project instructions, environment, summaries, past reasoning, tool definitions and results, attachments and prediction instructions. DSH may read, convert and upload attachments. Request extensions may include logs, identifiers or plugin inventories. Selecting another model or failing over may send this data to a different provider. Check the provider's policy first.

The plugin does not send unsent draft text to the Host, execute suggested tools or write predictions to the conversation. Plugin diagnostics use fixed messages. The plugin uploads no telemetry. DSH and providers have separate data handling practices.

## Usage and controls

Open Composer Predictions in the DSH plugin manager and open its component configuration. Turn off **Predict the next message** to stop predictions, or disable the plugin. Changing the prediction model affects future tasks only. The plugin uses DSH's catalog and does not manage credentials.

With an empty focused composer, Tab or Right Arrow accepts without sending. Use Ctrl+Z for native undo. Typing or attaching a file hides the suggestion until cleared. Escape dismisses it.

Predictions pause when DSH reports legacy Quill enabled and are checked again when it is disabled. If detection is unavailable, avoid enabling both. No Quill files, settings or links are modified.

The plugin stores the latest valid result and deduplication state per conversation and aggregate statistics locally through DSH. Dismissals and explicit empty results suppress further predictions for that context. A temporary failure requires a new trigger after a 60-second cooldown. Reopening or accepting the same result again does not inflate counts.

Disabling predictions retains the cache. Clearing the cache cancels tasks but keeps dismissals, empty results, protocol failures and cooldowns. It does not trigger a new call. Resetting statistics only affects new tasks. A DSH storage change triggers cleanup only when DSH confirms that the conversation is gone. If loading fails or the snapshot format is unknown, the plugin leaves the original file intact and works in memory. After restart, records may be lost, calls repeated or stale suggestions restored.

Use Node.js 24 and pnpm 11. Run pnpm install --frozen-lockfile and then node scripts/offline.mjs --ui for isolated checks and build. See integration/README.md in the source tree for controlled testing requirements.
