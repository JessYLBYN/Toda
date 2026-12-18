# 发布 Toda

在私有仓库 `JessYLBYN/Toda` 中发布带分发包的正式 Release 后，GitHub Actions 将分发包和更新说明同步到 `Toda_languages`。只有同步成功且版本高于本机版本，用户才会看到更新红点。

## 发布步骤

1. 在 `release.json` 里填写三段数字版本号，例如 `1.0.2`，提交并推送到 main。在干净的同一提交上运行下面的命令。
2. 检查 `output/Toda-v1.0.2.zip` 并在新目录解压试运行。脚本只打包 Git 已跟踪的运行文件。它会拒绝覆盖同名文件。把旧包移到其他目录后才可重新打包。
3. 在 [GitHub Releases](https://github.com/JessYLBYN/Toda/releases) 新建草稿，选择同一提交，标签用 `v1.0.2`。上传上一步生成的 ZIP，等待上传完成。正文填写面向用户的更新说明，最多 4000 个字符。**正文和运行包会公开给持有链接的人**，请检查是否有内部信息。运行包包含 Python 和前端运行代码、动画资源，需要用户本机有 Python 3.9 或更高版本。
4. 确认附件名称、标签、包内版本相符，关闭预发布选项并正式发布。请勿上传完整仓库压缩包。普通 push、单独建标签、保存草稿、预发布及编辑已有 Release 均不会同步。
5. 等待 [Toda production updates](https://github.com/JessYLBYN/Toda/actions/workflows/toda-release.yml) 成功。打开[线上更新接口](https://vkisnrblwxfbebnzqzwy.supabase.co/functions/v1/toda-updates)，核对版本、说明、下载地址和 SHA-256。下载后运行 `shasum -a 256 Toda-v1.0.2.zip` 与打包输出比对。用上一版在「设置 → 通用 → 软件更新」检查三个红点。用新版重启服务确认红点消失。

```sh
python3 -B -m unittest discover -s tools -p 'test_*.py'
node tools/test_notch_updates.cjs
deno test --no-lock tools/test_toda_release.ts
python3 -B tools/build_toda_release.py
```

## 联通测试与故障处理

- 在工作流页面选择 main 并点击 Run workflow，只验证 GitHub OIDC 身份和数据库读取，不上传文件或写版本。首次正式发布前，更新接口返回 `{"release":null}`。
- 脚本通过 GitHub 的临时身份发版，无需在仓库中配置 Supabase 管理密钥。只读取当前 Release 中指定的 ZIP，验证版本、大小、允许的路径、压缩包完整性和 GitHub 提供的摘要。
- 分发包上限为 512 MiB。发布时切成 5 MiB 的块写入私有桶，每块回读核验后才写版本记录。同一版本不能替换。只选数值最高的版本，补发旧版不会回退。请关注 Supabase 的存储与下载流量，旧版本和未完成上传的块不会自动删除。
- 网络中断可在 Actions 重跑失败任务。若原发布事件没有正确附件或内容有误，修正后发布新的正式版本。删除 GitHub Release 不会撤销 Supabase 的记录。紧急撤回需在 Supabase 中单独处理该版本，切勿清空共享存储桶。
- 安装过旧版 GitHub 检查逻辑的用户，需要手动更新一次。当前下载方式是解压运行，无静默安装。HTML 离线演示不检查更新。

## 服务端配置

`supabase/migrations` 中的 SQL 仅适用于首次创建版本表。Storage 使用名为 `toda-releases` 的私有桶，无匿名写入策略。仅 `toda-updates` 函数关闭旧式网关 JWT 校验，以便匿名读取已发布信息和按版本下载。发版写入由函数验证 GitHub 的签名、签发方、受众、有效期、所有者 ID、仓库、事件、标签和工作流路径。变更项目或仓库时同时核对客户端、工作流、发布脚本和函数中的固定地址与身份条件。
