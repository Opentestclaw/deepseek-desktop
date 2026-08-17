# @deepseek-ai/dsh-electron

[English](README.md) | 中文

DeepSeek Harness 的 Electron 客户端。Electron 窗口与进程管理归本应用所有，界面复用现有 Client 插件树，后台则启动现有 `dsh` CLI 子进程。

```text
Renderer -> sandboxed Preload API -> Electron Main -> stdio JSON-RPC -> dsh --profile desktop
```

安装依赖后从仓库根目录运行：

```sh
pnpm run dev:electron
```

开发启动器会构建 Host 与 Client 库、构建 Main 与 Preload、启动 Renderer Vite 服务，并把当前 Node 可执行文件和仓库根目录传给 Main。Main 使用该 Node 启动 `apps/cli/src/bin.ts --profile desktop`，完成协议初始化、请求关联、双事件流转发与取消传播；子进程异常退出后按有界指数延迟重启。关闭时先请求子进程写完响应并退出，再以 TERM 和 KILL 兜底。

从仓库根目录构建未签名的开发发行物。`package:electron:mac` 生成 macOS arm64 DMG 与 ZIP，`package:electron:win` 生成 Windows x64 NSIS 安装程序与 ZIP，`package:electron` 则用一次准备好的运行时构建两个目标。

```sh
pnpm run package:electron:mac
pnpm run package:electron:win
pnpm run package:electron
```

产物写入 `.artifacts/electron/`。macOS 应用包与 Windows 可执行文件使用 `apps/web/public/favicon.svg` 中的黑色 DeepSeek Harness 标识；electron-builder 会把这一共享源转换为各平台的原生图标格式。打包后的应用在 resources 目录内包含现有 CLI 与 `desktop` profile 的 production-only `pnpm deploy` 闭包。Main 让打包内的 Electron 可执行文件以 Node 模式运行该闭包，因此目标机器不需要仓库检出或另行安装 Node。应用仍监督独立子进程，不会把 Harness 合并进 Main。

Renderer 使用共享 `AppWebEntry` 壳与构建期本地插件清单。Web 应用仍读取 Host 生成的 manifest；Electron 不从子进程下载或执行 Client JavaScript。`desktop-capabilities.tsx` 占用共享设置插槽，明确说明原型入口缺少哪些能力，不展示模拟账号、用量、设备、市场安装、审查结果、自动化或更新数据。Dream Skin data 属性保留为稳定扩展锚点，真实功能装配仍由 Client 插槽注册表完成。

Preload 只导出固定 channel 的类型化 `api`、`rpc`、`events`、`native` 和 `window` 操作，不暴露 `ipcRenderer`、Node、文件系统 API 或进程创建；事件回调只接收已校验的 `ServerRequest` 数据。Main 对每次 IPC 调用校验发送 WebContents、frame origin、方法名与请求 schema。BrowserWindow 启用 context isolation 与 sandbox，关闭 Node integration 和 webview，拒绝任意导航与新窗口，仅把经过验证的 HTTP(S) 外链交给操作系统打开。

真实 Electron 冒烟测试：

```sh
pnpm run test:electron
```

该测试要求 Electron 包的生命周期脚本已经安装平台可执行文件。它验证 Renderer 隔离、精确的 Preload 表面、经真实 `desktop` profile 执行的 `session.list`，以及明确的不可用能力设置页。

## 模型体验

本应用不组装模型输入。会话启动后，模型选择、提示词、工具、流式输出、审批和持久事件仍完全由已装配的 Harness 插件负责，与 Web 相同。

#### KV Cache 影响

无；切换 GUI 载体不改变 provider 请求。

## 已知限制与后续工作

- 生成的是未签名开发发行物，尚未配置 macOS 签名与公证、Windows 代码签名、更新源或发行通道。
- 开发启动器启动时构建 Main 与 Preload；该次运行中只有 Renderer 接收 Vite 热更新。
- 首次下载目标平台的 Electron 与 builder 二进制时，依赖安装与打包需要网络访问。
- Cloud/worktree 执行、账号与计费、语音与设备、市场安装、完整 Git/PR Review、Browser/Computer Control 和应用更新要等对应能力提供方存在后才能启用。
