# How Quill Next predicts your next message

[简体中文](prediction.zh.md) · [Installation and controls](../README.md) · [Caching and costs](#caching-and-costs) · [Privacy and data flow](#privacy-and-data-flow)

## Why model capability matters more

**Next asks more of the model, especially in long conversations.** It keeps the context DSH makes available and uses a relatively open-ended [prediction prompt](../src/core/prompt.ts). The model decides which next step best fits your intent. This lets it draw on earlier requirements, but makes the quality of a suggestion more sensitive to how well it distinguishes current goals from completed work and outdated instructions.

Suppose you said “Only edit the docs. Wait for my approval before publishing.” After a dozen turns discussing the release process, the assistant asks “The docs are ready. Should I publish?” The model has to remember who makes that decision and distinguish a proposal from your approval. “Show me the changes first” and “Go ahead and publish” both sound natural, yet have very different consequences. **Accepting only fills a draft. Check it carefully before sending anything that authorizes a release, deletion, payment or permission change.**

| Situation | What to watch for |
| --- | --- |
| You set the scope early on, then spent several turns reading tool output | A suggestion may follow the latest log and miss a constraint that still applies |
| The assistant offers several options and you have expressed no preference | The model may pick one on your behalf |
| You asked for a single result and already got it | The model may repeat your request or invent an unnecessary follow-up |

These examples illustrate a design trade-off. We have yet to measure the quality gap between models on the same conversations. When choosing a model, look beyond context window size. Can it follow constraints over time, tell who said what, match your phrasing and respond before you start typing?

**The model has latitude over meaning. Its output format is strict.** The prompt asks it to choose one grounded continuation even when the exact wording is uncertain. It asks for no suggestion on personal, emotional or interpersonal topics, or when a prediction could reveal a quiz answer. The model can get this wrong. Turn predictions off before a quiz. The [parser](../src/core/protocol.ts) requires one top-level suggestion field, ignores extra fields, trims surrounding whitespace and treats empty strings as no suggestion. The prompt still requests a single-field JSON object such as `{"suggestion":"Show me the changes first"}` or `{"suggestion":null}`. Text must fit on one line within 240 Unicode code points. A null value is a valid outcome. Valid formatting alone cannot tell you whether the model understood your intent.

## How a prediction works

1. **Choose the model.** Next follows the provider, model and reasoning effort of the last eligible main request. Changing the model selector alone may leave predictions on the previous model. To compare results, complete a main request with the new model first. Next has no separate prediction model selector.
2. **Check eligibility.** A normal reply can trigger a prediction immediately when conditions are met. Opening history, restoring a window, restarting or re-enabling predictions can also trigger a request, usually after 500 ms of continuous eligibility. New suggestions can be generated for less than 24 hours after the last eligible main request ends. Predictions pause when legacy Quill status is unclear.
3. **Make a separate model call.** Next appends its prediction instruction to the model-visible messages DSH provides. It stays outside the agent loop, runs no tools requested by the prediction and adds nothing to the main conversation. Each task has a 10-second budget and a 4,096-token output limit.
4. **Show or hide the result.** Windows sharing a host can share one prediction for the same conversation and context. Typing hides the suggestion and preserves your draft. Clearing the composer can restore the suggestion. Esc stays available to DSH. If the model explicitly returns null, Next skips further generation for that context. Switching chats can leave a request running and billable.

## Caching and costs

```text
Main input     [System and project rules][History and tool records][User message]
Prediction     [System and project rules][History and tool records][User message][Reply][Prediction instruction]
               └────────────── Shared prefix the provider may reuse ────────────┘
```

This is a simplified view. DSH may compress history, convert attachments or change the message structure. Next sends context again. It cannot read the provider's cache directly or guarantee that both requests start with identical tokens.

| Cache | Benefit | Limitation |
| --- | --- | --- |
| Provider context cache | Reusing work on a matching prefix can lower input costs and reduce latency | A model call still takes place. Reads, uncached input, writes and output may all cost money. Long conversations can be expensive on a miss |
| Local suggestion cache | Clearing a draft can reveal a valid suggestion again without another model call | Each chat keeps only its latest valid suggestion and necessary state. Clearing this cache leaves the provider cache alone and does not trigger immediate regeneration |

For example, [DeepSeek context caching](https://api-docs.deepseek.com/guides/kv_cache/) uses shared prefixes. Behavior varies by provider, model and adapter.

### Reading the numbers

Open **Quill Next → Settings → Usage and cost details**. Check cache hit rate alongside usage and pricing coverage. The hit rate divides total cache reads by total input tokens across tasks with complete cache breakdowns. Low coverage means some tasks may be missing from the estimate. Failed, cancelled or unseen predictions can incur charges. Check your provider's bill for actual costs.

A controlled test on Windows with DSH 0.4.1-alpha.1 used DeepSeek Flash for three predictions. The figures exclude the main conversation calls.

| Uncached input | Cache reads | Output | Input cache hit rate | Mean latency |
| ---: | ---: | ---: | ---: | ---: |
| 926 tokens | 45,312 tokens | 34 tokens | About 98.00% | About 0.48 s |

For this sample, multiply 45,312 by the cache read price, 926 by the uncached input price and 34 by the output price. Add the three amounts and divide by 1,000,000 if rates are quoted per million tokens. Include any separately billed writes in your own calculation.

Timing ran from forwarding each request until its stream ended. The test used short synthetic chats, filtered out local reminders and tool and plugin metadata, and omitted reasoning content. The alpha.2 build used the same runtime files as 1.0.0. **The 98% measures the share of input tokens read from cache. It does not imply a 98% cost saving.** This sample cannot establish everyday latency, prediction accuracy or long-context performance.

## Prediction timing and latest task

Expand **Prediction timing and latest task** in Usage. Opening settings shows the last task to finish across all chats, including its completion time, provider, model, outcome and duration. This record stays in memory until the plugin restarts or you reset usage. Chats that never start a task do not update it.

- **Arrived before typing** covers valid suggestions for which the client observed a pending task and detected typing. Arrival means the client had the suggestion when typing started, even if it had not rendered. The first typing notification received across windows wins. Pasting alone, adding attachments, accepting directly and restoring cached suggestions do not count. Starting IME composition counts as typing even if you cancel it. Event delays can affect the sample.
- **Not shown yet** is the share of valid suggestions without a display notification. It can fall when cached suggestions appear later.
- **Suggestion latency** counts valid suggestions taking under 2 seconds, 2 to under 5 seconds, or at least 5 seconds. Timing runs from task start to result, including preparation but excluding the trigger delay and rendering. New counters are not backfilled.

Typing notifications carry only a task ID and whether the suggestion had arrived. They contain no keystrokes or draft text and trigger no model requests.

## Submissions after acceptance

Expand **Submissions after acceptance** in Usage. Acceptance means the suggestion was inserted. Quill compares it locally with the next user message queued in the same chat, once per suggestion. It compares text only, ignoring attachments and surrounding whitespace. Full text retained is the share of compared messages that keep the suggestion unchanged or include it in full with added text. Different text may indicate a topic change. Submitted without accepting counts shown suggestions followed by a user submission without an acceptance event. Switching chats alone does not count.

When DSH reports a queued message cancelled before the next turn starts, Quill reverses that comparison and keeps the display and acceptance counts. Editing the message in place updates the comparison. If a submission arrives first, Quill keeps the comparison category in memory for the latest submission per chat, up to 64 chats. Late acceptance events can correct the counts without restoring old suggestions. Restarts, clearing the cache, disabling predictions or lost events can prevent a comparison. Missing comparisons are excluded. No historical data is backfilled. The metrics store counts, a deduplication flag and, while a message is pending, its queue position and comparison category for cancellation. They do not retain user messages or read unsent drafts.

## Privacy and data flow

- **Sent to the provider.** DSH may send system prompts, project rules, environment details, messages, summaries, reasoning, tool definitions and results, submitted attachments and the prediction instruction. DSH may upload attachments again. Retries and failover can route context to another provider. Even cache hits require a request.
- **Kept locally.** Next keeps unsent draft text out of the prediction request. DSH stores suggestions, necessary state and aggregate statistics locally. Diagnostics count outcomes by category without saving an extra copy of the raw response. Suggestions can contain sensitive information.
- **Your controls.** For sensitive projects, quizzes or tight budgets, switch off **Predict the next message** before opening the chat. This leaves previous suggestions in storage and cannot recall requests already sent. Settings let you clear the prediction cache and reset statistics separately.

[Request construction](../src/host/request.ts) · [Scheduling](../src/core/round.ts) · [Local storage](../src/host/storage.ts) · [Full user guide](../README.md)
