# Quill Next 候选包验收

使用 yugyq/dsh-composer-quill-next 的 CI 安装包。核对 10 项内容（含 MIT LICENSE）。旧签名、旧包名和同名第三方的制品均不适用。日常开发环境的开关迁移须另行授权并核对来源，正式插件不读写旧候选的数据。

1. 使用 Node 24.22.3、pnpm 11.25.0 和系统 tar。运行 `pnpm install --frozen-lockfile --ignore-scripts`、`pnpm check`。检查不覆盖活动 dist，不调用模型。单元测试之外的七组离线检查从同一次生成的 tgz 解包加载。桌面联调仍须单独批准。
2. 主要集成分支为 rewrite。首次建立独立根提交，后续重要变更走短分支和 PR，审阅通过后压缩合并。PR 只检查。推送到 rewrite 后，已有同版本标签时只运行完整检查，不保存新候选。尚无同版本标签时由 Windows 托管 CI 在干净检出中构建一次，记录覆盖率、提交、运行编号、尝试编号和包摘要。CI 没有发布步骤。工作流仅适用于重构期，迁移分支前须同步调整触发条件和构建守卫。
3. 每次只选一个通过的 CI 运行。下载对应制品并保留其中的 tgz、SHA256SUMS 与 build.json。对照 GitHub 上的提交、运行及尝试编号，确认 origin 为 github-actions。使用 `Get-FileHash -Algorithm SHA256 -LiteralPath <安装包路径>` 核对 **tgz**，不使用外层下载 ZIP 的摘要。归档交给测试前和发布前都复核。同一包用于授权的受控测试、桌面安装、完整重启、多窗口、旧版共存和恢复验收。禁止把重打包的文件替换进已验收记录。变更产物或换候选后重新验收。
4. 阶段报告记录未验项、机型与宿主版本、恢复步骤和结论。发布前复核远端标签、Releases、权限及保护规则，确认目标版本未占用。取得用户明确确认后才可创建指向构建提交的版本标签和 GitHub Release。预发布版本标记为预发布。不得移动旧标签、强推或自动切换默认分支。

本地 `node scripts/offline.mjs --candidate` 仅限干净的 rewrite 检出预演。输出标为 local-rehearsal，不用于正式验收。已有同提交输出时不覆盖。自动化不读取账号、安装插件、启动桌面、执行模型联调或修改旧版。

## GitHub Releases 与 npm 双渠道

源码保持 `private: true`。[npm 清单规则](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#private)禁止从这个目录直接发布。所有检查仅读取源清单，在隔离目录生成交付包。工作流只有读取仓库和保存 CI 制品的能力，不含发布步骤或 npm 凭据。

### 演练

- 在 Node.js 24 和 pnpm 11 下执行 `node scripts/offline.mjs --rehearse-v1`。也可手动运行 Quill Next 工作流。此路径仅在暂存区使用目标版本，标为 `local-rehearsal`，不会上传候选或修改源码版本。演练包有公开分发所需字段，禁止将它上传到任何渠道。
- 常规检查运行 `pnpm check`。只有源码版本精确匹配 `scripts/distribution.mjs` 中的目标时，常规打包才会写入双渠道元数据。当前目标为 1.1.0。未匹配版本的私有包仍走原流程，不能用于 npm。
- 如果另行决定发布预览版，在版本 PR 中一起调整目标和源码版本。仅支持 alpha、beta、rc 加数字后缀，预览对应 npm 的 `next`，稳定版对应 `latest`。不要把试用版标成稳定版。更新中英文首页、版本徽章和更新记录时，公开下载入口必须指向已经上线的版本。

### 选择候选

先完成版本 PR 和 rewrite 构建。等待成功后记录仓库、提交、运行编号、尝试编号和安装包 SHA-256，并与验收人独立留存的记录核对。在该提交的干净检出中执行下列命令，参数不要全部从待验目录读取。脚本只校验文件和输入值的一致性，不能代替核验 GitHub 运行来源。

```powershell
node scripts/verify-distribution.mjs $CandidateDir $Commit $RunId $Attempt $ReviewedSha256
```

双渠道候选包含同一次构建的 tgz、SHA256SUMS、build.json 和目录投稿草案。只有完成隔离桌面安装、重启、多窗口、异常恢复、旧版回退与典型场景验证（采纳、Esc 交由宿主、切换会话、保留已有草稿）的同一包，才可申请正式发布。若修改清单、运行文件或随包文档，必须换新候选复验。

### 分发与核对

1. 确认 npm 身份、包名归属、版本是否可用、目标标签、GitHub 发行权限与 tag。查询返回 404 不能证明拥有包名。单独取得发布授权后，GitHub 与 npm 使用同一份已验 tgz。不要从目录重打包，不覆盖旧版。
2. 若一侧失败，记录已完成的渠道，停止扩大推荐。确认已上传字节、版本和权限后仅补做缺失的一侧。保留旧下载地址，不移动既有标签。
3. 分别从 GitHub Release 和 npm 对应版本下载到不同目录，保留下载来源和实际版本。再执行下列命令。两份下载都必须匹配原候选摘要。随后检查 npm dist-tags、公共源与镜像，实测按名称和指定版本安装、重启及回退。

```powershell
node scripts/verify-distribution.mjs $CandidateDir $Commit $RunId $Attempt $ReviewedSha256 $GitHubTgz $NpmTgz
```

4. 经单独确认后按[社区目录要求](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md)只提交 `data/plugins/yugyq__dsh-composer-quill-next.yml`。先验证其 Release 链接可下载且摘要正确，说明独立重写、与旧版的差异及不可双开。网站收录、npm 发布、DSH 内发现页上架需分别核实。使用 [市场索引](https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json) 和真实 DSH 搜索确认包名、版本、来源及安装结果。保留旧版条目。
