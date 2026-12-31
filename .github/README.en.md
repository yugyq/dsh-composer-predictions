![Quill Next · 续笔](assets/banner.svg)

<p align="center">
  <a href="https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1"><img src="assets/release.svg" alt="Preview alpha.1"></a>
  <a href="https://github.com/yugyq/dsh-composer-quill-next/actions/workflows/rewrite.yml"><img src="https://github.com/yugyq/dsh-composer-quill-next/actions/workflows/rewrite.yml/badge.svg?branch=rewrite" alt="Quill Next CI"></a>
  <a href="../LICENSE"><img src="assets/license.svg" alt="MIT"></a>
</p>

<p align="center">
  <a href="https://github.com/yugyq/dsh-composer-quill-next/releases/tag/v1.0.0-alpha.1"><strong>Download preview</strong></a>　·　<a href="../README.md">User guide</a>　·　<a href="https://github.com/yugyq/dsh-composer-quill-next/issues/new/choose">Report an issue</a>　·　<a href="README.md">简体中文</a>
</p>

## Quill Next · Press Tab to draft your next message

After a DeepSeek Harness reply, Quill Next can suggest a follow-up in gray in the empty composer. Press <kbd>Tab</kbd> to edit it, or start typing your own message. **Accepting a suggestion never sends it.**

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
3. In DSH, open **Plugins → Add plugin**, select the verified `.tgz`, and confirm the name and version before enabling it.

<details>
<summary>Verify on Windows</summary>

Run this in PowerShell in the download directory. Compare the hash against the release checksum, ignoring case. Do not install if they differ.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\dsh-composer-quill-next-1.0.0-alpha.1.tgz'
```

**SHA-256 · v1.0.0-alpha.1**<br>
`570eeca068fe7bc6ee7b2639ef793cb50af92d0a0c59fd7191a6d5243a7583bd`

</details>

## Keyboard controls

| Action | Control |
| --- | --- |
| Accept into the draft | Focus the empty composer and press <kbd>Tab</kbd> or <kbd>→</kbd> |
| Dismiss this suggestion | <kbd>Esc</kbd> |
| Undo acceptance | <kbd>Ctrl</kbd> + <kbd>Z</kbd> |
| Write your own | Type or attach a file. Clear the composer to restore an eligible suggestion. |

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

[Integration tests](../integration/README.md) · [Evaluation](../evaluation/README.md) · [Candidate checks](../RELEASE.md) · [MIT license](../LICENSE)
