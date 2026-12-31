# 参与续笔 · Contributing

[报告问题或建议功能](https://github.com/yugyq/dsh-composer-quill-next/issues/new/choose) · [旧版功能调研](https://github.com/yugyq/dsh-composer-quill-next/issues/new?template=quill-survey.yml) · [私密安全报告](SECURITY.md)

## 提交反馈

描述你当时要完成的任务、实际发生的情况和希望看到的结果。预测质量问题可给一段虚构对话，写出实际建议和你会输入的下一句。若你希望留空，也请说明原因。用量问题请区分模型请求、界面展示和供应商扣费，避免公开账单或真实上下文。

## 提交改动

1. 从 `rewrite` 创建分支，PR 也以它为目标。每次聚焦一个问题，涉及交互时附上脱敏的复现步骤。
2. 使用 Node.js 24、pnpm 11，在独立源码目录执行下列命令。检查在 `.generated` 内运行。如果日常插件链接指向源码目录，避免直接构建覆盖 `dist`。
3. 修复问题时补回归用例。说明已验证的平台、未覆盖的场景及新增请求对隐私和费用的影响。文档改动请核对双语链接和版本状态。

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm check
```

[集成测试](integration/README.md) · [预测评估](evaluation/README.md) · [交付流程](RELEASE.md)

## English

Use [the issue forms](https://github.com/yugyq/dsh-composer-quill-next/issues/new/choose) for bugs and ideas. For prediction feedback, include a synthetic exchange, the suggestion and what you would type, including when you would prefer silence. Report vulnerabilities [privately](SECURITY.md).

Branch from and target `rewrite`. Use Node.js 24 and pnpm 11 with the commands above. Checks run in `.generated`. Avoid overwriting a live plugin's `dist`. Keep changes focused, add a regression test for fixes and document tested environments, gaps and potential data or cost impacts. Check both languages when editing documentation.
