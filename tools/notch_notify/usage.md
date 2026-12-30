# Toda 每日 Token 用量

用运行智能体的用户在项目根目录启动服务，打开终端打印的本机网址，进入刘海菜单的 Usage。需要 Python 3.9 或更高版本及其标准库（包含 SQLite）。Windows 下可将下文的 `python3` 换成 `py -3`。直接打开 HTML 文件、仅部署静态页面或在另一台电脑上运行服务，都无法直接读取当前设备的私有日志。

```sh
python3 tools/notch_usage.py
```

## 第一次接入和修改设置

1. 首次启动本机服务并打开预览时，Toda 检查系统命令、常见应用和编辑器扩展、已有数据目录。检测不会运行智能体或打开对话文件。已检测到安装、只发现数据目录、未检测到会分开显示。仅有 Cursor 桌面版不能证明已经安装 Cursor CLI。
2. 首次打开欢迎面板时，已检测到的智能体排在前面。每个智能体只有一个开关，名称下方列出支持的权限。开关初始关闭，打开并确认后启用全部所列权限。「暂不接入」会保存空选择，Esc 退出不保存。
3. 在「设置 → 通用 → 智能体接入」管理各个智能体。Codex 开关同时控制用量、任务列表、聊天进度和[双向对话](README.md#自动匹配-codex-任务)。旧版「部分接入」点一次全开，再点一次全关。只有「保存设置」才会生效。「取消」放弃更改，「重新检测」保留未保存的选择。API 页只控制各服务商的用量统计。
4. 同一本机用户保存过接入选择后，重新启动或更新桌面应用都会直接进入主页。选择「暂不接入」也会记住。原有的接入范围和时间继续有效，新检测到的智能体保持关闭。应用运行期间收起面板再展开，仍会回到上次所在的页面。
5. 授权记录在本机 Toda 采集目录中的 `connections.json`，包含版本、选择、授权时间、进度语言和用于处理多窗口冲突的编号。文件缺失或损坏时默认关闭。不会修改智能体、登录配置或终端启动文件，也不会请求输入密码或 API Key。停止同步不清除之前的聊天收件箱、采集文件或智能体自己的数据。取消对话检索授权并保存时会清除对应的任务记忆。

远程开发机、WSL 或容器可以在该环境中运行 `python3 tools/notch_usage.py --setup`。按提示分别输入用量、进度的 ID，例如 `codex claude`。回车沿用原选择，输入 `-` 清空。随后用 `y` 或 `n` 选择是否显示 Codex 任务，最后键入 `yes` 才保存。用量读取、导出和命令行采集都使用同一份授权。每个独立设备或用户需要分别确认。

用 `python3 tools/notch_usage.py --check` 重新检测安装状态，只有已确认的用量来源才会检查记录和导入文件，不发起账号查询。看到 `ready` 表示近七天有记录，`idle` 表示发现文件但最近七天内未识别出用量，`missing` 表示没有找到记录，`capture` 表示需要接入输出。出现 `partial` 或 `error` 时检查 `issues` 中的权限、路径、格式、数据库或解压提示。更改环境变量后需重新启动服务。

## 进度摘要模型与用量

进度摘要由本机服务统一使用 Kaon Router。下表列出后台适配器和导入用量时可用的来源 ID。其他服务商的凭据不会自动启用摘要或切换模型。无需把密钥写入项目、网页、聊天或设置文件。项目不会自动读取 `.env`。变量变化后请重新启动服务并打开新打印的网址。原任务会话的接入方式见[私聊说明](README.md)。

| 服务商和官方接口 | 来源 ID | 密钥变量 | 默认模型 | 可选模型变量 |
| --- | --- | --- | --- | --- |
| [千问 · 百炼北京](https://help.aliyun.com/zh/model-studio/qwen-api-via-openai-chat-completions/) | `qwen` | `DASHSCOPE_API_KEY` | `qwen-plus` | `TODA_QWEN_MODEL` |
| [Kimi · 中国站](https://platform.kimi.com/docs/api/chat) | `kimi` | `MOONSHOT_API_KEY` | `kimi-k3.1-pro` | `TODA_KIMI_MODEL` |
| [DeepSeek](https://api-docs.deepseek.com/api/create-chat-completion/) | `deepseek` | `DEEPSEEK_API_KEY` | `deepseek-flash` | `TODA_DEEPSEEK_MODEL` |
| [Grok · xAI Responses](https://docs.x.ai/developers/rest-api-reference/inference/responses) | `grok` | `XAI_API_KEY` | `grok-4.7` | `TODA_GROK_MODEL` |
| [Kaon Router](https://kaon-router.kaonai.com) | `kaon` | `TODA_KAON_API_KEY` | `kaon/gemini-3.1-flash-lite` | `TODA_KAON_MODEL` |

运行 `python3 tools/notch_usage.py --check` 查看后台配置状态，命令不发起推理。设置里的 API 页只控制用量统计，模型由后台指定。私聊内容沿原任务会话发送。摘要请求设置 2,048 个输出 Token 的上限。

这里统计已导入的用量记录和通过 Toda 发起且返回可靠计数的摘要调用。千问、Kimi、DeepSeek 和 Kaon 读取 `usage.prompt_tokens` 和 `usage.completion_tokens`，Grok 读取 `usage.input_tokens` 和 `usage.output_tokens`。已包含的推理和缓存明细不再累加。不会从服务商网页、手机端、第三方客户端或全账号账单自动拉取历史。上游超时、未返回用量或计数不一致会导致少计，请以账单为准。

### 用 Kaon 生成进度摘要

macOS 安装版和本机命令行服务均可使用。请在 Kaon 后台轮换曾在聊天或截图中公开过的推理密钥。不要使用管理凭据。

**macOS 安装版**　在本机终端运行下方命令，从隐藏输入提示保存到当前用户的登录钥匙串。命令只写入 Toda 专用条目。请使用可信的本机安装包。

```sh
python3 -c 'import getpass,sys,warnings; warnings.simplefilter("error",getpass.GetPassWarning); sys.stdout.write(getpass.getpass("Kaon key > ").strip())' | /Applications/Toda.app/Contents/MacOS/Toda --store-summary-key
/Applications/Toda.app/Contents/MacOS/Toda --check-summary-key && echo "OK"
```

已有不同密钥时，写入会拒绝覆盖。确认轮换时用 `--replace-summary-key` 替换第一行的 `--store-summary-key`。检查命令只验证钥匙串能否读取格式正确的条目，不联网验证授权。退出再打开 Toda，在「设置 → 通用 → 智能体接入」阅读共享提示后保存。保存会为所有勾选了进度的来源启用摘要。安装版启动时通过匿名管道把密钥交给内置服务。钥匙串锁定或安装包签名变更导致无法读取时，进度仍可在本机显示。临时签名的本地预览版使用按构建隔离、名带 preview 后缀的钥匙串条目。更换预览构建需要重新配置，该构建不会读取旧构建的钥匙串条目。可在「钥匙串访问」移除 `Toda · Kaon progress summaries` 条目后重启。其他电脑安装同一个安装包不会获得此密钥。

**命令行预览**　以下操作仅影响本次启动。

1. 在系统终端进入本项目目录，在原启动命令后加 `--kaon`。只启动本机预览可运行 `python3 tools/notch_usage.py --kaon`。要同时接管已有任务，可运行 `python3 tools/notch_usage.py --codex-thread THREAD_ID --kaon`，将 `THREAD_ID` 换为原会话编号并先核对[接管条件](README.md#接管一条-codex-会话)。同样可以与 `--agent-session` 一起使用。只启动预览不会自动接管任务。
2. 在终端的隐藏提示处输入新推理密钥。默认使用 Gemini 3.1 Flash-Lite。程序向 Kaon 请求 `/v1/models` 核对可用目录。目录里只有备用模型时使用备用模型。鉴权失败或两个模型均不可用时会停止并提示。目录临时不可用时仍优先尝试默认模型。终端无法隐藏输入时会退出。关闭进程后需要重新输入。
3. 打开终端输出的本机网址，在首次接入流程或「设置 → 通用 → 智能体接入」打开目标智能体的开关并保存。之前只授权过本机处理时，添加远程服务后仍继续在本机处理。需要使用远程摘要时，在智能体接入页查看共享说明并保存选择。要将摘要消耗计入统计，可在 API 页打开 Kaon Router 的用量开关。这个开关不影响摘要生成。
4. 打开有明确计划的私聊后，进度条先显示本地处理后的步骤，摘要成功后自动替换为短标题和解释。默认不发送聊天文字。另行勾选[对话进度与任务记忆](progress-memory.md)后，会在 Supabase 存储对话片段和任务记忆，并发送相关内容给模型服务。两种模式都不发送附件或工具输出。计划文字可能含有敏感内容，详见[发送范围和费用](active-tasks.md#进度摘要)。
5. 关闭对应智能体的「聊天进度」并保存，即可停止为该来源发送计划。后台没有配置 Kaon 密钥时，所有进度条都保留原始步骤。终端输入的密钥只在本次运行中使用。

也可由本机凭据管理器向启动进程提供 `TODA_KAON_API_KEY`。如需指定其他已授权的文字模型，可设置 `TODA_KAON_MODEL`，程序会跳过模型目录。无需修改 Codex 的模型配置。Kaon 用量仅包括已授权记录的本机摘要消耗和手动导入数据，不代表整个账号账单。

#### 自动切换摘要模型

两种进度来源都先尝试 Gemini 3.1 Flash Lite。生成计划摘要或动作节点遇到超时、限流、服务不可用、请求不兼容、响应截断或返回格式不合要求时，后台向同一个 Kaon Router 使用同一份授权，再尝试一次 Claude Haiku 4.5（`kaon/claude-haiku-4-5-20251001`）。主备请求各设 6 秒网络超时。不会接入其他地址、申请新密钥或改变原来执行任务的 Agent。下一组新节点优先尝试主模型。

- 每组最多两次请求，最多会产生两笔推理费用。有用量授权时，能取得可靠计数的两次调用都按实际请求模型入账，包括返回格式不合要求的调用。超时的请求也可能在服务器计费。
- 密钥或授权错误、余额不足、明确的内容拒绝均直接保留本机进度。权限撤销后停止提交备用请求。两者都失败时，界面继续使用本机节点或原始计划。已有结果随进度内容缓存，轮询不会反复重试。
- 备用模型仅用于摘要，和主模型共用网络、服务及账号额度。整个中转故障时，依靠本机进度显示。

#### 单次自测

运行 `python3 tools/notch_usage.py --test-kaon`，按提示隐藏输入推理密钥。单次自测仅验证所选模型，不自动追加备用请求。该命令会向 Kaon 的 `/v1/chat/completions` 发送一次**可能计费**的测试请求，只使用检查任务列表布局、将间距从 16 像素调至 12 像素和核对窄屏显示三条虚构步骤。它会检查中文、节点顺序、格式和间距数值，并在终端输出标题、说明、耗时及服务返回的 Token 数。自测完成后退出，不读取现有任务或聊天，也不写入 Toda 用量统计。

**导入已有调用的用量。** 先在 API 页为来源启用用量统计。可以在本机将每行一条的 JSON 记录送入采集器。只需要响应编号、模型、时间和用量，建议事先移除对话原文。以下为字段示例，时间应换成真实调用的 Unix 时间戳。

```json
{"id":"example-call-1","created":1797541200,"model":"qwen-plus","usage":{"prompt_tokens":10,"completion_tokens":5,"total_tokens":15}}
{"id":"example-call-2","created_at":1797541201,"model":"grok-4.7","usage":{"input_tokens":10,"output_tokens":5,"total_tokens":15}}
```

按服务商分文件，使用对应来源 ID。以下命令只读入本机已有文件，不发起新的推理。

```sh
python3 tools/notch_usage_capture.py qwen < qwen-usage.jsonl
python3 tools/notch_usage_capture.py grok < grok-usage.jsonl
```

采集文件只保存响应编号的散列、模型、时间、输入和输出数。相同来源和响应编号只统计一次。若某个编码工具已经记录同一批调用，避免再导入该批数据，跨来源无法可靠去重。

## 七种工具的接口与接入条件

| 工具 | 可核对的接口或格式 | Toda 实际读取范围 |
| --- | --- | --- |
| [Codex (GPT)](https://learn.chatgpt.com/docs/app-server) | App Server 的 `account/usage/read` 有可选的 `dailyUsageBuckets`，`thread/tokenUsage/updated` 是会话事件 | 本机自动读取会话。点击查询可另看已登录的 ChatGPT 账号日报，仅有 API Key 时不能依赖该日报。 |
| [Claude Code](https://platform.claude.com/docs/en/manage-claude/claude-code-analytics-api) | `GET /v1/organizations/usage_report/claude_code` 按 UTC 日期分页 | 本机自动读取会话。当前版本不请求组织管理员凭据或组织数据。 |
| [WorkBuddy](https://www.workbuddy.cn/apiDocs/) | [套餐用量](https://www.codebuddy.cn/docs/workbuddy/Usage)以积分计量。[企业观测指标](https://www.workbuddy.cn/apiDocs/?article=observability-metrics)的首 Token 耗时是延迟，无法换算成消耗量。未核实个人逐日 Token 接口。 | 自动读取有逐次 Token 的本机日志。没有明细的版本无法补算。 |
| [Antigravity CLI](https://antigravity.google/docs/cli/headless/) | `--output-format stream-json` 逐步提供 `step_update.usage` | 可自动读取有计数的本机日志，或接入实时输出。只计已完成步骤，忽略会话累计结果。 |
| [OpenCode](https://opencode.ai/docs/cli/commands/) | `opencode stats --days 7 --json` 可用于核对，[会话 API](https://opencode.ai/docs/build/api/) 可按消息查询 | 直接只读查询本机数据库或兼容旧文件，按消息时间归日，无需开放网络端口。 |
| [Cline](https://github.com/cline/cline/blob/main/sdk/packages/core/docs/messages-contract-v1.md) | v1 消息格式中的助手消息 `metrics` | 读取本机 CLI 会话和编辑器任务记录，支持下方列出的配置目录。 |
| [Cursor CLI](https://forum.cursor.com/t/discrepancies-between-cursor-cli-usage-and-billing/164471/7) | `--output-format stream-json` 的 `result.usage`。[管理 API](https://cursor.com/docs/account/teams/admin-api) 的团队用量并不能可靠区分 CLI 与编辑器。 | 接入 CLI 的最终事件。未采集的交互式会话没有可靠的补录途径。 |

## 怎么看

- 收起时，顶部和底部数字条、悬停气泡与排列预览统一显示最近 24 小时的输出 Token。每次刷新按记录时间滚动计算，跨午夜不清零。旧记录离开时间范围后数值可能下降。只有输入时显示 0，没有可用记录时显示横线。
- 展开首页后，左侧大数字与收起时一致。右侧「今日输入」从本地时间今天零点开始累计，「今日总量」等于今日输入加今日输出。选择历史日期不会改变这三个数字。
- 例如，过去 24 小时内昨天输出了 700 个 Token，今天输入了 8,100 个、输出了 27 个，首页从左到右显示 727、8,100 和 8,127。
- 在「首页 → 用量详情」选择最近 7 天中的某一天。历史日期的总量、输入量和输出量单独列在日期按钮下方，分时柱状图、智能体和模型占比随日期更新。将光标悬停在小时或智能体上可看明细。收起再展开时保留选中的日期，切到「任务列表」后重置为今天。
- 总量为输入加输出，按各来源的记录口径包含可识别的缓存。推理 Token 已包含在输出的来源不会另加一次。模型名缺失时显示“未记录模型”。总量不代表账单，不能据此推算套餐剩余额度、实际费用或任务耗时。
- “智能体 2/3”表示已允许统计的 3 个来源中，当天有 2 个提供了可计数记录。未发现日志、当日无记录和读取异常均有单独提示。横线表示没有可用记录。部分记录读取异常时，汇总只包含解析成功的部分。
- 每 15 秒刷新本机明细。服务断开后保留上次结果并提示刷新失败。旧版写入项目目录的统计快照已停用。

## 查询账号日报

接入 Codex 用量后，在「首页 → 用量详情」点击「查询账号日报」，或单独运行 `python3 tools/notch_usage.py --accounts`。只有这样才会尝试通过厂商接口查询。日报保留各服务商自己的日期，可能跨设备、有时差或延迟。界面单独列出最近七个日期，未返回显示横线，明确返回 0 才显示 0。日报与逐次明细可能重叠，因此不会相加。

- **Codex** 需要在服务运行环境的 `PATH` 中能找到支持该方法的官方 `codex`，且已登录支持日报的账号。只请求报表，不创建模型任务。

同一个预览服务将结果在内存缓存 60 秒。出现“未发现官方 CLI”时，请先确认服务所在进程能找到对应程序。缺少登录、权限或数据时，本地明细仍然可用。

## 本机自动读取

| 来源 | 读取位置与规则 |
| --- | --- |
| [Codex](https://github.com/openai/codex/blob/main/codex-rs/core/src/state/session.rs) | `~/.codex/sessions` 和 `archived_sessions`。同一文件优先使用 `token_usage_record.usage`，按响应编号去重。旧日志按 `token_count` 累计量的差值统计。读取 `.jsonl.zst` 归档优先使用 Python 自带的 `compression.zstd`，如果当前 Python 没有这个模块，则需要系统已有 `zstd` 命令。 |
| [Claude Code](https://code.claude.com/docs/en/how-claude-code-works) | `~/.claude/projects/**/*.jsonl`，包含本地子智能体。相同消息及请求编号只统计最终记录。输入包含普通输入、创建缓存和读取缓存。 |
| [WorkBuddy 本机日志格式](https://pkg.go.dev/github.com/nerv-base/mytoken@v0.6.1/internal/harness/workbuddy) | `~/.workbuddy/projects/**/*.jsonl`，读取逐请求的 `message.usage` 或 `providerData` 用量字段。优先采用消息编号去重。没有逐请求明细时不按积分折算。 |
| [OpenCode](https://opencode.ai/docs/troubleshooting/) | 只读打开 `~/.local/share/opencode/opencode.db` 的消息表，无此库时兼容 `storage/message` 的旧 JSON 文件。优先按提供的总量拆分，避免重复计入推理。 |
| [Cline](https://github.com/cline/cline/blob/main/sdk/packages/core/docs/messages-contract-v1.md) | `~/.cline/data/sessions/*/*.messages.json` 的助手消息指标，以及本机任务和 VS Code、Cursor 等编辑器下的 `saoudrizwan.claude-dev/tasks/*/ui_messages.json`。旧格式优先读总量，明确为 Anthropic 协议时才另外加缓存。 |
| [Antigravity CLI](https://antigravity.google/docs/cli/headless/) | `~/.gemini/antigravity-cli/brain/*/.system_generated/logs/` 下的 `transcript.jsonl` 和 `transcript_full.jsonl`。只统计有时间和用量的步骤，同一会话与步骤只计一次。缺少计数的旧版本无法从文本还原。 |

这些本机格式可能随客户端版本变化。服务进程需要与客户端相同的用户目录和读取权限。支持以下路径设置，建议使用绝对路径。服务不会修改智能体的配置。

- Codex、Claude Code、WorkBuddy 的根目录分别可通过 `CODEX_HOME`、`CLAUDE_CONFIG_DIR`、`WORKBUDDY_HOME` 指定。Antigravity CLI 可用 `TODA_AGY_BRAIN` 指向 `brain` 目录。
- OpenCode 可用 `OPENCODE_DB` 指定 SQLite 文件，或用 `XDG_DATA_HOME` 指定 `opencode` 的父目录。
- [Cline](https://github.com/cline/cline/blob/main/docs/getting-started/config.mdx) 支持 `CLINE_DIR`、`CLINE_DATA_DIR` 和 `CLINE_SANDBOX_DATA_DIR`。编辑器会按平台查找默认用户和独立配置文件，包括 Code、Code - Insiders、Cursor、VSCodium、Windsurf、Antigravity，以及当前系统的 VS Code Server、Cursor Server、`VSCODE_PORTABLE` 和 `VSCODE_AGENT_FOLDER`。远程目录必须在当前进程中可见。

## 跨电脑、WSL 和容器

| 平台 | 编辑器配置根目录 | Toda 采集和导入目录 |
| --- | --- | --- |
| macOS | `~/Library/Application Support` | `~/Library/Application Support/Toda/usage` |
| Windows | `%APPDATA%` | `%LOCALAPPDATA%\Toda\usage` |
| Linux | `$XDG_CONFIG_HOME`，默认 `~/.config` | `$XDG_DATA_HOME/Toda/usage`，默认 `~/.local/share/Toda/usage` |

可以设置 `TODA_USAGE_DIR` 自定义 Toda 目录。采集器和预览要使用同一目录。若客户端运行在隔离环境，请在能读到日志的来源端先完成接入确认，然后运行以下命令。目标必须是尚不存在的新目录。

```sh
python3 tools/notch_usage.py --export ./remote-dev
```

将生成的整个 `remote-dev` 文件夹复制到接收端的 Toda 目录下的 `imports` 中，例如 `imports/remote-dev/codex.toda.jsonl`。支持 `imports` 直接放文件，或按每台设备放一层子目录。下次刷新会自动读取并按接收端时区归日。文件只含源端近七个自然日内的逐次统计，不会再导出导入的记录或账号日报。跨时区时七天窗口的边界可能有差异。

同来源的相同请求标识会去重。不同工具记录同一次调用、日志缺少稳定编号、远程环境未导出或历史记录已清除时，无法保证全部还原。文件包含模型名、时间、输入输出量和散列标识等使用元数据，只在可信设备间传递，避免存入项目仓库或公开目录。

## Cursor CLI 输出采集

[Cursor 官方说明](https://forum.cursor.com/t/cursor-hooks-token-usage-support/147216)中，普通钩子没有完整的用量字段。接入后，设置中的「复制启动命令」可复制前缀。在 Toda 项目目录内追加原本要交给 Cursor 的任务。使用这个入口会启动真实的命令行任务，复用 Cursor 自己的登录状态。终端仍会显示最终回复，采集器仅按所选权限写入计数或聊天进度。未授权、已撤销或更新待确认时启动命令会拒绝执行。

```sh
python3 tools/notch_usage_capture.py cursor --run "$PROMPT"
```

原有工具链也可以保留自己的启动命令。支持 [Cursor CLI 结果事件](https://forum.cursor.com/t/discrepancies-between-cursor-cli-usage-and-billing/164471/7) 的版本，可将原本就要执行的终端调用接到采集器。以下命令会实际调用 Cursor，请只在有任务时运行。按安装情况将 `agent` 替换成 `cursor-agent`。

```sh
agent -p --output-format stream-json "$PROMPT" | python3 tools/notch_usage_capture.py cursor --passthrough
```

采集器从最终 `result.usage` 读取输入、缓存读写和输出。若结果没有时间戳，则按收到结果的本机时间归日，请勿把没有时间戳的旧记录当作实时结果导入。`--passthrough` 将原始输出传给下一环节，省略它只保存统计。未经过采集器的交互会话不会自动补录。

## Antigravity CLI 输出采集

当本地日志缺少字段时，可在原有任务上追加采集管道。下面命令也会执行真实任务。输入包含可识别的缓存读取，输出中已包含的思考量不会再加一次。同一会话、同一步骤的日志与实时事件只计一次。无时间的步骤按接收时间归日。

```sh
agy -p "$PROMPT" --output-format stream-json | python3 tools/notch_usage_capture.py antigravity --passthrough
```

## 小队长聊天进度

下面介绍的是同步到私聊里的本机状态消息。聊天右侧的[进度摘要](active-tasks.md#进度摘要)由后台统一处理。启用摘要服务后，打开私聊会将已授权来源的计划步骤或固定词表中的动作标签交给该服务生成短标题和解释。单独授权[对话进度与任务记忆](progress-memory.md)后，还会根据可见对话和任务记忆检索早期结论、识别分支。API 页开启统计后，检索与摘要调用按服务返回的 Token 用量计入。

单独打开「聊天进度」后，小队长在当前设备读取授权后新产生的可见对话。用户提问可以提供主题，只有助手的回复能触发进度。同步采用中英文关键词规则，把已识别的主题和状态组合为短句。例如用户询问登录功能、助手回复测试通过，聊天右侧会出现「检查通过」节点，简体中文下悬停可看到「登录 · 检查通过」。这种单独授权的本机摘要不发送或保存原文、工具参数和内部推理，也不会为此另行调用模型。启用双向对话后的记录方式见[聊天与动作节点](README.md#聊天与动作节点)。普通用户主动发送的 Toda 聊天消息仍按 [Chat 存储规则](README.md) 保留。

- 预览打开并轮询本机聊天时，服务约每 4 秒检查一次。只处理最近 60 秒内且晚于授权时间的记录，每轮选取会话最新可识别的普通状态。短时间相同进度合并为静默提示。识别为等待确认的消息按事件时间分别计数。未识别的内容会跳过，关键词可能误判状态。需要指定确认文案时请用[本机私聊接口](README.md)。
- Codex、Claude Code、WorkBuddy、Antigravity CLI、Cline 使用最新本机消息，OpenCode 使用 SQLite 的助手文本和上下文，Cursor 仅处理经过采集器的最终回复。只有用量文件、导入用量、历史归档或旧版格式可能无法提供进度。超大或没有时间的消息可能被跳过。
- 活动任务的 `agentId` 使用智能体 ID，必要时补充 `sessionId` 以区分并行任务。能唯一匹配时沿用任务的小队长，否则使用该工具的默认小队长。已由小队长接收新回复的 Codex 会话会跳过重复的本机进度摘要。
- 豆包和火山方舟接入已暂停，本版本的引导、自动扫描、账号日报、CLI 采集和导出都不包含它们。已有数据不会被删除。

## 本机数据和验证

- 自动读取的使用记录只在内存中缓存时间、去重标识、模型名和计数。显式采集的记录保存在对应平台的 Toda 目录中，仅写入时间、散列标识、模型名和计数。日志中的对话、回复和代码不会写入统计文件。
- 本机 `GET /usage.json` 返回按天的汇总、来源状态和更新时间。收起时和首页大数字都使用 `output24h`，`total24h` 为同期输入与输出合计。首页右侧使用 `days` 最后一天的 `input` 和 `total`，用量详情使用选中自然日的数据。账号查询使用同源 `POST /usage/accounts`，要求请求头 `X-Toda-Usage: 1` 和空请求体。服务只监听回环地址，请勿转发到外网。不会上传用量到 Supabase。
- 执行 `python3 -B -m unittest discover -s tools -p "test_notch*.py"` 离线测试来源格式和授权控制、路径发现、跨设备去重、接口权限和模拟报表。已有 Chrome 和 `playwright-core` 时，可用 `node tools/test_notch_connections.cjs` 在隔离目录测试首次接入和更新。用 `node tools/test_notch_usage.cjs "$PREVIEW_URL"` 对照运行中的服务检查页面。将 `PREVIEW_URL` 设为启动时打印的完整网址。
