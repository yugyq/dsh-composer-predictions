# Quill Next 候选包验收

使用 yugyq/dsh-composer-quill-next 的 CI 安装包。核对 10 项内容（含 MIT LICENSE）。旧签名、旧包名和同名第三方的制品均不适用。日常开发环境的开关迁移须另行授权并核对来源，正式插件不读写旧候选的数据。

1. 使用 Node 24.22.3、pnpm 11.25.0 和系统 tar。运行 `pnpm install --frozen-lockfile --ignore-scripts`、`pnpm check`。检查不覆盖活动 dist，不调用模型。单元测试之外的五组离线检查从同一次生成的 tgz 解包加载。桌面联调仍须单独批准。
2. 主要集成分支为 rewrite。首次建立独立根提交，后续重要变更走短分支和 PR，审阅通过后压缩合并。PR 只检查。推送到 rewrite 后由 Windows 托管 CI 在干净检出中构建一次，记录覆盖率、提交、运行编号、尝试编号和包摘要。CI 没有发布步骤。工作流仅适用于重构期，迁移分支前须同步调整触发条件和构建守卫。
3. 每次只选一个通过的 CI 运行。下载对应制品并保留其中的 tgz、SHA256SUMS 与 build.json。对照 GitHub 上的提交、运行及尝试编号，确认 origin 为 github-actions。使用 `Get-FileHash -Algorithm SHA256 -LiteralPath <安装包路径>` 核对 **tgz**，不使用外层下载 ZIP 的摘要。归档交给测试前和发布前都复核。同一包用于授权的受控测试、桌面安装、完整重启、多窗口、旧版共存和恢复验收。禁止把重打包的文件替换进已验收记录。变更产物或换候选后重新验收。
4. 阶段报告记录未验项、机型与宿主版本、恢复步骤和结论。发布前复核远端标签、Releases、权限及保护规则，确认目标版本未占用。取得用户明确确认后才可创建指向构建提交的版本标签和 GitHub Release。预发布版本标记为预发布。不得移动旧标签、强推或自动切换默认分支。

本地 `node scripts/offline.mjs --candidate` 仅限干净的 rewrite 检出预演。输出标为 local-rehearsal，不用于正式验收。已有同提交输出时不覆盖。自动化不读取账号、安装插件、启动桌面、执行模型联调或修改旧版。
