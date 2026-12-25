# pi-ui

`pi-ui` 是基于 [Pi](https://github.com/earendil-works/pi) 官方 RPC 接口和 [MyGo](https://github.com/egoist/mygo) 的桌面客户端。应用层统一命名为 `pi-ui`，底层 Agent、CLI、RPC 和配置仍称为 `Pi`。Go 负责原生窗口、Pi 子进程和本地状态，React 负责与 Codex 桌面版相同布局风格的对话界面。

![pi-ui 成品界面截图](./demo.png)

## 已实现

- Codex 风格的深色三栏布局、项目分组、最近会话和会话搜索。
- 通过 Pi JSONL RPC 发送消息，实时渲染文本、思考内容和工具执行过程。
- 新建、恢复和停止会话；Pi 会话保存在 Pi 自己的会话目录中。
- 模型选择，以及 `off / minimal / low / medium / high / xhigh / max` 思考等级。
- Markdown、代码块、工具参数/输出折叠卡片、消息复制。
- 图片附件、中文输入法、Enter 发送、Shift+Enter 换行。
- 原生项目目录选择、会话详情、深色/浅色/跟随系统外观。
- 可用的文件、编辑、视图和帮助菜单，以及对应快捷键。
- 扩展中心：安装、移除和更新 Pi Packages。
- 新建、编辑、启停和删除 Extensions、Skills、Prompt Templates、Themes。
- 添加、编辑、启停、删除和检查 MCP 服务器，保留认证字段。
- 自定义 Pi 和 Node.js 路径，自动检测常见安装位置。
- Windows、macOS Universal、Linux amd64/arm64 构建。
- 带签名的全量自动更新，明确禁用增量更新（`deltas: 0`）。
- 本地会话索引持久化，不复制或保存 Pi 的 API 密钥。

## 环境要求

- Windows 10/11，包含 WebView2 Runtime；macOS 12+；Linux 需要 GTK 3 和 WebKitGTK 4.1（或 4.0）。
- Go 1.27.3 或更新版本。
- Node.js 22.19 或更新版本。
- 已安装并可正常运行的 Pi。本项目使用本机 `~/.pi/agent/bin/pi-launcher.js`，也支持 PATH 中的 `pi`。

直接使用 Pi 源码构建时，先按 Pi 仓库文档完成构建，然后在应用的“设置 → Pi 运行时”中选择：

```text
packages/coding-agent/dist/bundle/cli.js
```

认证、模型目录、扩展、Skills、MCP 和工具权限都由 Pi 管理，与运行 Pi CLI 时一致。

通过侧边栏的“扩展中心”或 `Ctrl+Shift+X` 打开资源管理。用户级配置写入 `~/.pi/agent`，项目级配置写入当前项目的 `.pi`。变更后相关 Pi RPC 进程会重启，对话历史保留，下一条消息使用新配置。

## 开发

```powershell
npm install --ignore-scripts
npm run dev
```

本机如果没有配置默认 Node，可直接运行：

```powershell
.\dev.ps1
```

MyGo 会启动 Vite 和原生窗口。前端修改支持热更新；Go 修改会重新编译并重启窗口。

## 构建

只生成 Windows 可执行文件：

```powershell
.\build.ps1
```

或手动执行：

```powershell
npm run build -- -skip-installer
```

输出：

```text
build/windows-amd64/pi-ui.exe
```

需要 MyGo 的安装包时运行 `.\build.ps1 -Installer` 或 `npm run build`。安装包构建可能需要下载 NSIS。

### macOS

在 macOS 上生成 Universal（Apple Silicon + Intel）应用和 DMG：

```sh
npm run build -- -platform darwin/universal
```

输出 `build/darwin-universal/pi-ui.app` 和对应 DMG。macOS 使用原生应用菜单、隐藏式标题栏和系统外观。公开分发时可在 `mygo.config.ts` 的环境变量中配置 Developer ID 与 notarization。

### Linux

```sh
npm run build -- -platform linux/amd64,linux/arm64
```

每种架构都会生成可执行文件、tar.gz、DEB、RPM、PKGBUILD 和 `install.sh`。通过 `install.sh` 或解压目录安装的版本支持应用内自动更新；DEB/RPM 等系统包由对应包管理器更新，应用会禁用内置自更新。

### 一次构建全部平台

```sh
npm run build -- -platform darwin/universal,windows/amd64,linux/amd64,linux/arm64
```

MyGo 不依赖 cgo，可交叉编译。macOS 的 DMG、Developer ID 签名和公证需要 macOS runner。

## 检查与测试

```powershell
npm run typecheck
npm test
go test ./...
```

前端测试覆盖流式文本拼接、权威消息替换、工具调用状态和历史恢复。Go 测试使用模拟 JSONL RPC 子进程，不调用真实模型，不消耗 token。

资源测试覆盖 Skill 新建、读取、启停和删除，MCP 配置修改与认证字段保留，以及标准目录之外的删除防护。

## 结构

```text
main.go                       MyGo 窗口与应用生命周期
internal/desktop/service.go   会话服务、模型控制和事件转发
internal/desktop/rpc.go       并发安全的 Pi JSONL RPC 客户端
internal/desktop/launcher.go  Pi/Node 运行时解析
internal/desktop/store.go     本地会话索引与设置
internal/desktop/resources.go Pi 扩展资源发现与安全视图
internal/desktop/resource_actions.go Package、资源和 MCP 配置变更
internal/desktop/updates.go    全量自动更新状态与偏好
.github/workflows/release.yml 三平台发布与更新清单
src/App.tsx                   前端状态与流式事件归并
src/components/               侧边栏、消息、输入框和设置界面
src/styles.css                Codex 风格深浅色主题
```

## 说明

- Pi 的读写文件、执行命令等工具拥有当前用户权限，和 CLI 相同。请在可信项目目录中使用。
- 安装或更新 Package 会下载并执行第三方扩展代码。扩展中心在安装和更新前会要求确认，请只使用可信来源。
- 应用设置和会话索引保存在 MyGo 的用户数据目录；完整对话仍由 Pi 保存。
- 如果模型返回 `reasoning.effort value "none" is not supported`，请在思考等级菜单选择 `off` 或该模型支持的等级，不要使用 `none`。

## 全量自动更新

应用启动 10 秒后开始检查，之后每天检查一次。也可以在“帮助 → 检查更新…”中手动检查。设置中可分别控制自动检查和后台下载，下载完成后在下次启动时生效。

`mygo.config.ts` 中 `updates.deltas` 固定为 `0`，不会生成或下载 `.delta` 增量包。每个平台发布独立的完整归档和 `update-<platform>.json`，更新前必须通过 Ed25519 签名验证。

### 更新密钥

`update/mygo-update.pub` 是应用内置公钥。`update/mygo-update.key` 是发布私钥，已被 `.gitignore` 排除，必须备份到密码管理器，并设置为 CI 的 `MYGO_UPDATER_PRIVATE_KEY` secret。私钥丢失后，已安装客户端会拒绝后续更新。

本地签名构建：

```sh
export PI_DESKTOP_UPDATE_GITHUB="owner/repository"
export MYGO_UPDATER_PRIVATE_KEY="$(cat update/mygo-update.key)"
npm run build -- -platform darwin/universal,windows/amd64,linux/amd64,linux/arm64
```

也支持 `PI_DESKTOP_UPDATE_URL=https://downloads.example.com/pi-ui` 的 HTTPS 更新目录。未设置更新源的本地构建不会启用自动更新。

### GitHub Releases 发布

仓库包含 `.github/workflows/release.yml`，按 `desktop-v<version>` 标签构建：

- macOS：`darwin/universal`
- Windows：`windows/amd64`
- Linux：`linux/amd64` 和 `linux/arm64`

发布步骤：

1. 更新 `package.json` 的 `version`，并添加同版本 `CHANGELOG.md` 小节。
2. 在 CI 配置 `MYGO_UPDATER_PRIVATE_KEY`；可选配置 Windows 签名证书。
3. 创建并推送标签，例如 `git tag desktop-v0.2.0 && git push origin desktop-v0.2.0`。
4. 工作流创建草稿、并行上传三个平台的完整更新包和 manifest，然后发布。

更新源使用 `desktop-v` 前缀，不会与仓库中其他产品的 latest release 冲突。macOS/Windows 的应用签名与更新签名校验是两套独立机制，公开分发时都应配置。

