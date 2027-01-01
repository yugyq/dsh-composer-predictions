![Quill Next · 续笔](assets/banner.svg)

<p align="center">
  <a href="https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.1.0"><img src="assets/release.svg" alt="Release 1.1.0"></a>
  <a href="https://www.npmjs.com/package/dsh-composer-quill-next"><img src="https://img.shields.io/npm/v/dsh-composer-quill-next?label=npm&amp;color=cb3837" alt="npm version"></a>
  <a href="https://github.com/yugyq/dsh-composer-quill-next/actions/workflows/rewrite.yml"><img src="https://github.com/yugyq/dsh-composer-quill-next/actions/workflows/rewrite.yml/badge.svg?branch=rewrite" alt="Quill Next CI"></a>
  <a href="../LICENSE"><img src="assets/license.svg" alt="MIT"></a>
  <a href="https://afdian.com/a/yugyq"><img src="assets/afdian.svg" alt="Support Quill Next on Afdian"></a>
</p>

<p align="center">
  <a href="https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.1.0"><strong>Downloads</strong></a>　·　<a href="https://www.npmjs.com/package/dsh-composer-quill-next">npm package</a>　·　<a href="../README.md">User guide</a>　·　<a href="https://github.com/yugyq/dsh-composer-quill-next/issues/new/choose">Report an issue</a>　·　<a href="README.md">简体中文</a>
</p>

## Quill Next · Press Tab to draft your next message

After a DeepSeek Harness reply, Quill Next can suggest a follow-up in gray in the empty composer. Press <kbd>Tab</kbd> to edit it, or start typing your own message. **Accepting a suggestion never sends it.**

[First run](#first-run-and-rollback) · [How it works](#how-predictions-work) · [Compare versions](#which-quill-fits-your-workflow) · [Roadmap](#roadmap) · [Feature survey](https://github.com/yugyq/dsh-composer-quill-next/issues/new?template=quill-survey.yml)

![Illustration of a suggested follow-up becoming an editable draft after pressing Tab.](assets/demo-en.svg)

<details>
<summary>Desktop screenshots before and after pressing Tab</summary>

Windows 11 · DSH 0.4.1-alpha.1 · Quill Next alpha.1. These screenshots use a local simulated reply. Select an image to enlarge it.

| ① Suggested in gray | ② Accepted as a draft |
| :--- | :--- |
| [![Gray suggestion](assets/suggestion.png)](assets/suggestion.png) | [![Editable, unsent draft](assets/accepted.png)](assets/accepted.png) |

</details>

> [!IMPORTANT]
> **Predictions are on by default and can cost extra.** Even opening history may send model-visible context and attachments to a provider. Turn off **Predict the next message** in Settings to stop predictions. [Data and costs](../README.md#before-enabling)

**New in 1.1.0 — Predict only after new replies.** Turn this on to restore cached suggestions without requesting new ones when browsing history. It is off by default. Settings also show latency and how often suggestions arrive before you start typing. [Changelog](../CHANGELOG.md)

## Installation

1. **Disable legacy Quill first.** Settings and statistics stay separate. Next pauses when it cannot verify legacy status.
2. In **Plugins → Add plugin**, enter `dsh-composer-quill-next@1.1.0` ([npm](https://www.npmjs.com/package/dsh-composer-quill-next/v/1.1.0)). Install, check the name and version, then enable.
3. If the registry is unavailable, download `dsh-composer-quill-next-1.1.0.tgz` and `SHA256SUMS` from [v1.1.0](https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.1.0). Verify the checksum and paste the full path without quotes instead of the package name. Keep the file. Source archives omit the compiled plugin.

<details>
<summary>Verify on Windows</summary>

Run this in PowerShell in the download directory. Compare the hash against the release checksum, ignoring case. Do not install if they differ.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\dsh-composer-quill-next-1.1.0.tgz'
```

SHA-256 · `71db3a0b7e725c79c793a63a31846923ead4ac3d66332cef184c78f558daf0c2`

</details>

## First run and rollback

1. Check **Quill Next → Settings → Predict the next message**. To try predictions, use a new chat without private data. Both the chat and the prediction may incur charges.
2. Try “Suggest three fields for a product list. Wait for my confirmation before giving two example rows.” Leave the composer empty after the reply. If a suggestion appears, press **Tab** and check that it remains an unsent draft. **Ctrl+Z** undoes acceptance.
3. **No suggestion?** Clear text, quotes and attachments after saving your draft. Confirm legacy Quill is disabled. The model can also return no suggestion. See **Usage and cost details** before retrying. Missing prices do not mean free calls.

<details>
<summary>Switch back to legacy Quill</summary>

Turn predictions off, let active requests finish and disable Next. Save drafts and note any local files you still need to attach. Fully quit and reopen DSH, then enable only legacy Quill. Check drafts and reattach missing files. No need to delete either plugin’s data.

</details>

## How predictions work

**Model capability matters more in long chats.** Next gives the model a relatively open-ended instruction and the context DSH makes available. The model must decide which earlier constraints still apply and what you have already finished. A weaker model may repeat a completed request or choose an option you never preferred. Check the draft before sending.

Next uses the last eligible main request’s provider, model and reasoning effort for a separate call. A matching prefix can make input cheaper and faster to process. A cache miss can make a long chat expensive. Redisplaying a locally saved suggestion takes no new model call.

[How the model decides](../docs/prediction.md) · [Cache and cost example](../docs/prediction.md#caching-and-costs) · [Privacy and data flow](../docs/prediction.md#privacy-and-data-flow)

## Keyboard controls

| Action | Control |
| --- | --- |
| Accept into the draft | Focus the empty composer and press <kbd>Tab</kbd> or <kbd>→</kbd> |
| Undo acceptance | <kbd>Ctrl</kbd> + <kbd>Z</kbd> |
| Write your own | Type or attach a file. Clear the composer to restore an eligible suggestion. |

## Which Quill fits your workflow?

Try Next if you want a follow-up after a reply. Stay with legacy Quill for draft assistance or manual-only requests. Disable the active plugin before switching.

| Task | [Legacy Quill 0.35.16](https://github.com/yugyq/dsh-composer-quill/blob/v0.35.16/README.md) | Next 1.1.0 |
| --- | --- | --- |
| Suggest the next message | Can cycle through alternatives | One suggestion at a time |
| Work on a draft | Continue or rewrite it | Hides suggestions and does not submit unsent draft text |
| Reuse an earlier message | Local prefix matching in this conversation | No history completion |
| Request only on demand | Manual-only mode | Turning off predictions also leaves no single-request control |
| Choose a model | Separate model available | Reuses the last confirmed main request’s model |
| Press <kbd>→</kbd> | Cycle when alternatives exist | **Accept into the draft** |

**[What matters most when switching to Next?](https://github.com/yugyq/dsh-composer-quill-next/issues/new?template=quill-survey.yml)** Three single-choice questions and an optional example. Keeping the current focus is an option too. Your GitHub issue will be public. Please omit private conversations.

## Roadmap

[Changelog](../CHANGELOG.md) · [Contribute](../CONTRIBUTING.md) · [Report a vulnerability privately](../SECURITY.md)

**Next is still in development.** Version 1.1.0 focuses on empty-composer suggestions. Legacy features are still missing. Billing varies by provider.

| Stage | Question | How we decide |
| --- | --- | --- |
| Now · 1.1.0 | Can users switch safely? | Verified installation, restart, two clients and rollback on Windows DSH 0.4.1-alpha.2 with the same package. |
| Next · Assess readiness | What gets sent or billed on history access, model changes and stops? | Verify actual calls against billing, document tested platforms, costs and rollback. |
| Research · Legacy features | What prevents a switch? | Use concrete tasks and migration impact to select one small trial or keep the current focus. |

No retirement date has been set for legacy Quill. Sending unsent drafts to a model would require separate privacy and consent review. Survey options are not delivery commitments.

## FAQ

<details>
<summary>Why doesn't it finish a sentence I'm typing?</summary>

Quill Next predicts a complete follow-up. Draft text, attachments and references hide suggestions. Even in an empty composer, you may see nothing if the model skips a suggestion or a recent valid request is unavailable.

</details>

<details>
<summary>How do I turn it off? What happens to pending calls?</summary>

In DSH, open Quill Next settings and disable **Predict the next message**. Switching conversations may leave requests running. Sent requests can still cost money. Turn predictions off before a quiz to avoid seeing answers early.

</details>

<details>
<summary>What changed since alpha.1?</summary>

Version 1.0.0 pauses predictions when legacy status is unknown. Settings distinguish a confirmed pause from a failed status query.

</details>

[Report an issue](https://github.com/yugyq/dsh-composer-quill-next/issues/new/choose) with DSH and plugin versions, steps and a sanitized example. Keep keys, private conversations and billing details out of public reports.

## Support Quill Next

I'm yugyq, the developer of Quill Next. My Afdian page is [https://afdian.com/a/yugyq](https://afdian.com/a/yugyq).

If Quill Next saves you some typing, you can help cover AI development tools, model testing and DSH compatibility work. Sponsorship is optional. Quill Next is free and open source, with all features available to everyone. Feedback and bug reports are welcome too.

[Integration tests](../integration/README.md) · [Evaluation](../evaluation/README.md) · [Candidate checks](../RELEASE.md) · [MIT license](../LICENSE)
