![Quill Next · 续笔](assets/banner.svg)

<p align="center">
  <a href="https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1"><img src="assets/release.svg" alt="Preview alpha.1"></a>
  <a href="https://github.com/yugyq/dsh-composer-quill-next/actions/workflows/rewrite.yml"><img src="https://github.com/yugyq/dsh-composer-quill-next/actions/workflows/rewrite.yml/badge.svg?branch=rewrite" alt="Quill Next CI"></a>
  <a href="../LICENSE"><img src="assets/license.svg" alt="MIT"></a>
  <a href="https://afdian.com/a/yugyq"><img src="assets/afdian.svg" alt="Support Quill Next on Afdian"></a>
</p>

<p align="center">
  <a href="https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1"><strong>Download preview</strong></a>　·　<a href="../README.md">User guide</a>　·　<a href="https://github.com/yugyq/dsh-composer-quill-next/issues/new/choose">Report an issue</a>　·　<a href="README.md">简体中文</a>
</p>

## Quill Next · Press Tab to draft your next message

After a DeepSeek Harness reply, Quill Next can suggest a follow-up in gray in the empty composer. Press <kbd>Tab</kbd> to edit it, or start typing your own message. **Accepting a suggestion never sends it.**

[First run](#first-run-and-rollback) · [Compare versions](#which-quill-fits-your-workflow) · [Roadmap](#roadmap) · [Feature survey](https://github.com/yugyq/dsh-composer-quill-next/issues/new?template=quill-survey.yml)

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

## Try the preview

1. **Disable legacy Quill first.** The public alpha.1 may still predict when it cannot verify legacy status. Settings and statistics are not migrated.
2. Download `dsh-composer-quill-next-1.0.0-alpha.1.tgz` and `SHA256SUMS` from [v1.0.0-alpha.1](https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1). Verify the checksum. Source archives omit the compiled plugin.
3. In DSH, open **Plugins → Add plugin**, paste the full path of the verified `.tgz` without quotes, and install. Confirm the name and version before enabling. Keep the package. Dependencies may require network access.

<details>
<summary>Verify on Windows</summary>

Run this in PowerShell in the download directory. Compare the hash against the release checksum, ignoring case. Do not install if they differ.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\dsh-composer-quill-next-1.0.0-alpha.1.tgz'
```

**SHA-256 · v1.0.0-alpha.1**<br>
`570eeca068fe7bc6ee7b2639ef793cb50af92d0a0c59fd7191a6d5243a7583bd`

</details>

## First run and rollback

1. Check **Quill Next → Settings → Predict the next message**. To try predictions, use a new chat without private data. Both the chat and the prediction may incur charges.
2. Try “Suggest three fields for a product list. Wait for my confirmation before giving two example rows.” Leave the composer empty after the reply. If a suggestion appears, press **Tab** and check that it remains an unsent draft. **Ctrl+Z** undoes acceptance.
3. **No suggestion?** Clear text, quotes and attachments after saving your draft. Confirm legacy Quill is disabled. The model can also return no suggestion. See **Usage and cost details** before retrying. Missing prices do not mean free calls.

<details>
<summary>Switch back to legacy Quill</summary>

Turn predictions off, let active requests finish and disable Next. Save drafts and note any local files you still need to attach. Fully quit and reopen DSH, then enable only legacy Quill. Check drafts and reattach missing files. No need to delete either plugin’s data.

</details>

## Keyboard controls

| Action | Control |
| --- | --- |
| Accept into the draft | Focus the empty composer and press <kbd>Tab</kbd> or <kbd>→</kbd> |
| Dismiss this suggestion | <kbd>Esc</kbd> |
| Undo acceptance | <kbd>Ctrl</kbd> + <kbd>Z</kbd> |
| Write your own | Type or attach a file. Clear the composer to restore an eligible suggestion. |

## Which Quill fits your workflow?

Try Next if you want a follow-up after a reply. Stay with legacy Quill for draft assistance or manual-only requests. Disable the active plugin before switching.

| Task | [Legacy Quill 0.35.16](https://github.com/yugyq/dsh-composer-quill/blob/v0.35.16/README.md) | Next public alpha.1 |
| --- | --- | --- |
| Suggest the next message | Can cycle through alternatives | One suggestion at a time |
| Work on a draft | Continue or rewrite it | Hides suggestions and does not submit unsent draft text |
| Reuse an earlier message | Local prefix matching in this conversation | No history completion |
| Request only on demand | Manual-only mode | Turning off predictions also leaves no single-request control |
| Choose a model | Separate model available | Reuses the last confirmed main request’s model |
| Press <kbd>→</kbd> | Cycle when alternatives exist | **Accept into the draft** |

**[What matters most when switching to Next?](https://github.com/yugyq/dsh-composer-quill-next/issues/new?template=quill-survey.yml)** Three single-choice questions and an optional example. Keeping the current focus is an option too. Your GitHub issue will be public. Please omit private conversations.

## Roadmap

[Track alpha.2 checks](https://github.com/yugyq/dsh-composer-quill-next/milestone/1) · [Changelog](../CHANGELOG.md) · [Contribute](../CONTRIBUTING.md) · [Report a vulnerability privately](../SECURITY.md)

**Public download: alpha.1.** The unreleased alpha.2 candidate passed single-window restart and legacy rollback checks on Windows with DSH 0.4.1-alpha.1. A separate, limited API replay used synthetic conversations and filtered context. Multiple windows, online installation and billing reconciliation remain open.

| Stage | Question | How we decide |
| --- | --- | --- |
| Now · Verify alpha.2 | Does Next pause when legacy status is unknown and distinguish that from a settings query failure? | Test restart, multiple windows, coexistence and rollback on one candidate. Check for duplicate calls and unintended edits. |
| Next · Assess readiness | What gets sent or billed on history access, model changes and stops? | Verify actual calls against billing, document tested platforms, costs and rollback. |
| Research · Legacy features | What prevents a switch? | Use concrete tasks and migration impact to select one small trial or keep the current focus. |

No retirement date has been set for legacy Quill. Sending unsent drafts to a model would require separate privacy and consent review. Survey options are not delivery commitments.

## FAQ

<details>
<summary>Why doesn't it finish a sentence I'm typing?</summary>

Quill Next predicts a complete follow-up. Draft text, attachments and references hide suggestions. Even in an empty composer, you may see nothing if the model skips a suggestion, a recent valid request is unavailable, or you dismissed the suggestion for this context.

</details>

<details>
<summary>How do I turn it off? What happens to pending calls?</summary>

In DSH, open Quill Next settings and disable **Predict the next message**. Switching conversations may leave requests running. Sent requests can still cost money. Turn predictions off before a quiz to avoid seeing answers early.

</details>

<details>
<summary>What changed on the development branch?</summary>

The development branch pauses predictions when legacy status is unknown. It distinguishes a confirmed pause from a settings page that cannot read status. These protections are not in the public alpha.1 preview.

</details>

[Report an issue](https://github.com/yugyq/dsh-composer-quill-next/issues/new/choose) with DSH and plugin versions, steps and a sanitized example. Keep keys, private conversations and billing details out of public reports.

## Support Quill Next

I'm yugyq, the developer of Quill Next. My Afdian page is [https://afdian.com/a/yugyq](https://afdian.com/a/yugyq).

If Quill Next saves you some typing, you can help cover AI development tools, model testing and DSH compatibility work. Sponsorship is optional. Quill Next is free and open source, with all features available to everyone. Feedback and bug reports are welcome too.

[Integration tests](../integration/README.md) · [Evaluation](../evaluation/README.md) · [Candidate checks](../RELEASE.md) · [MIT license](../LICENSE)
