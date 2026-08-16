# @deepseek-ai/dsh-electron

[English](README.md) | 中文

DeepSeek Harness 的源码开发版 Electron 客户端。Electron 窗口与进程管理归本应用所有，界面复用现有 Client 插件树，后台则启动现有 `dsh` CLI 子进程。

```text
Renderer -> sandboxed Preload API -> Electron Main -> stdio JSON-RPC -> dsh --profile desktop
```

安装依赖后从仓库根目录运行：

```sh
pnpm run dev:electron
```

开发启动器会构建 Host 与 Client 库、构建 Main 与 Preload、启动 Renderer Vite 服务，并把当前 Node 可执行文件和仓库根目录传给 Main。Main 使用该 Node 启动 `apps/cli/src/bin.ts --profile desktop`，完成协议初始化、请求关联、双事件流转发与取消传播；子进程异常退出后按有界指数延迟重启。关闭时先请求子进程写完响应并退出，再以 TERM 和 KILL 兜底。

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

- 本包是开发应用，不生成安装包、签名、公证、更新源或发行通道。
- 开发启动器启动时构建 Main 与 Preload；该次运行中只有 Renderer 接收 Vite 热更新。
- 首次下载 Electron 平台可执行文件时，依赖安装需要网络访问。
- Cloud/worktree 执行、账号与计费、语音与设备、市场安装、完整 Git/PR Review、Browser/Computer Control 和应用更新要等对应能力提供方存在后才能启用。
