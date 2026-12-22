# 发布 Toda

客户端匿名读取 [JessYLBYN/Toda 的 GitHub Releases](https://github.com/JessYLBYN/Toda/releases)。它在最近 30 条发布中选取含对应平台附件的最高正式版本。普通 push、草稿和预发布不触发红点。发布流程不向 Supabase 写入文件或版本记录。

## 双平台公开预览

在 `release.json` 中同时设置三段版本号 `version` 和正整数 `preview`。例如 1.0.2 和 1 对应标签 `v1.0.2-preview.1`。预览安装包仅放在标有 **Pre-release** 的发布页，不替换正式包，不推送给正式用户。将来从同一版本的预览升级到正式版也会提示更新。

1. 在 Mac 跑 `python3 -B tools/macos/build.py --check` 和 `python3 -B tools/macos/build.py --preview`。检查产物为 `output/Toda-v1.0.2-preview.1-macOS.pkg`。保留本地测试模式与正式签名模式的区别。
2. 推送到 main 后手动运行 [Build and test Windows installer](https://github.com/JessYLBYN/Toda/actions/workflows/windows-installer.yml)。工作流只读源码，在全新的 Windows x64 环境安装、启动和卸载。检查通过后从对应提交的运行记录取出 `Toda-Windows-x64` 里的 MSI。该流程不会自行发布软件。
3. Windows 构建使用 Windows 2025 runner 中的 .NET Framework 4.8 编译器、WiX 3 和 Python 3.12。构建脚本固定并校验来自 Python 官方的嵌入式解释器及来自 NuGet 的 Microsoft WebView2 SDK。可在具备这些工具的 Windows x64 上手动执行 `python -B tools/windows/build.py`。安装测试脚本仅在干净的 GitHub 托管 runner 运行。
4. 先建 GitHub 预发布草稿。上传同一源码版本的 PKG、MSI 和 SHA256SUMS.txt，核对 GitHub 的附件摘要和标题后发布，注明未签名、未公证及系统要求。以未登录状态下载复核。对正式版本，先移除 `preview`，使用正式签名流程，禁止将预览附件改名冒充正式签名包。
5. 用 `node tools/test_notch_updates.cjs --windows`、`--macos` 和无参数分别验证更新链接。Windows 客户端只接受同一仓库下对应正式版本的 `Toda-v版本号-Windows-x64.msi`，正式签名和分发需要另行配置。

## 正式版本的 Windows 安装测试

在不含 `preview` 的正式版本上运行同一个 Windows 工作流或执行 `python -B tools/windows/build.py`，只生成带有 `unsigned-test` 标记的测试包。例如 `Toda-v1.0.2-unsigned-test-Windows-x64.msi`。工作流检查文件名、安装后的程序版本和快捷方式，启动应用后卸载。测试包不带发布者签名，不能改名上传到正式 Release。正式分发仍需单独签名并验证。

测试包使用源码中的版本号。正式签名包发布后，测试用户需手动安装同版本的签名包。

## Mac 打包与验证

使用安装了 Xcode、Python 3.11+ 和 uv 的 Mac。构建时 uv 会在项目的 `.build/mac-python` 下准备固定版本的两套 CPython，应用内置通用二进制和标准库。构建脚本从当前工作区中挑选 Git 跟踪的运行文件，不会复用已有的发行 ZIP。正式构建请使用干净的发布提交。

```sh
python3 -B tools/macos/build.py --check
python3 -B tools/macos/build.py --pkg
node tools/test_notch_updates.cjs --macos
```

`--check` 使用独立目录测试有无刘海、首次确认、四边展开和收起。`--pkg` 生成 `output/Toda-v版本号-macOS-local.pkg`，自动解包检查安装位置、脚本、版本、CPU 架构和内置服务。测试包使用本地临时应用签名，安装器未签名，不可对外发布。构建不会安装或替换当前应用。

正式包使用同一开发团队的 [Developer ID Application 和 Developer ID Installer](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/) 证书，并在钥匙串中预先配置 [Apple 公证](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)凭据。以下命令会将安装包提交给 Apple。参数只传证书显示名称和钥匙串配置名称，勿传密码或私钥。

```sh
python3 -B tools/macos/build.py --release \
  --app-identity "$APP_SIGNING_IDENTITY" \
  --installer-identity "$INSTALLER_SIGNING_IDENTITY" \
  --notary-profile "$NOTARY_PROFILE_NAME"
```

仅使用通过签名、公证、票据装订和 Gatekeeper 检查的 `output/Toda-v版本号-macOS.pkg`。用干净的 Mac 测试首次安装和覆盖升级。检查安装器要求退出已运行的 Toda，安装至「应用程序」后只启动一次，未确认接入前不读取使用记录。安装到离线卷或无桌面用户时不自动打开。核实 Dock、浏览器和登录项中没有多余入口。应用保留用户选择的停靠边。

## GitHub 发布步骤

1. 在 `release.json` 写入新版本号，例如 `1.0.2`，提交并推送到 main。用同一提交运行以下检查并构建便携版。发布 Mac 应用时，另按上节生成正式安装包。

```sh
python3 -B -m unittest discover -s tools -p 'test_*.py'
node tools/test_notch_updates.cjs
node tools/test_notch_updates.cjs --macos
python3 -B tools/build_toda_release.py
```

2. 在 [GitHub Releases](https://github.com/JessYLBYN/Toda/releases) 新建草稿，选择相同提交，标签用 `v1.0.2`。上传 `Toda-v1.0.2.zip` 和同版本的 `Toda-v1.0.2-macOS.pkg`。只有 ZIP 时，Mac 用户仍会看到最近一次有正式安装包的版本。不要上传本地测试包、用户数据或工作区备份。
3. 核对附件名称和版本，确认附件上传完整且正文可公开。关闭预发布选项，正式发布。**正式发布后附件立即对外可见。** [验证工作流](https://github.com/JessYLBYN/Toda/actions/workflows/toda-release.yml) 仅校验附件，不负责阻止错误发布或回滚。带安装包的版本使用 macOS runner 验证公证和签名。
4. 匿名访问 [GitHub 发布列表](https://api.github.com/repos/JessYLBYN/Toda/releases?per_page=30)，确认 GitHub 已为每个附件生成 SHA-256。下载链接必须指向同一仓库、同一标签和相符文件名，例如 `https://github.com/JessYLBYN/Toda/releases/download/v1.0.2/Toda-v1.0.2-macOS.pkg`。对比下载后的 `shasum -a 256` 和 GitHub 摘要。用上一版检查「设置 → 通用 → 软件更新」三处红点，安装新版后再次检查。
5. GitHub 接口暂时不可用或触发限速时，用户可从 Releases 页面手动下载。本次运行内已确认的更新会保留，失败后等待 15 分钟自动重试。

## 旧版迁移

已发布的 v1.0.1 便携包和旧式本机启动器仍读取原更新源，首次迁移需从 GitHub 手动安装新版本。不要用新文件覆盖已发布的同版本附件。仓库中旧版更新函数和数据库迁移仅保留为历史兼容资料，不参与新版本分发。多语言数据独立维护。
