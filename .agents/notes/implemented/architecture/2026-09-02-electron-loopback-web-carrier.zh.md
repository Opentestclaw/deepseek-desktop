# Agent Note: Electron 使用带鉴权的回环 Web 承载层

Status: implemented

[English](2026-09-02-electron-loopback-web-carrier.md) | 中文

## 问题

桌面应用必须跟随官方 Web 客户端，且不维护第二份静态客户端名单或并行 RPC 协议。打包后的应用还需要完整的 Harness 运行时、原生子进程辅助程序、经过鉴权的 Renderer 通信和确定性的进程清理，同时不能要求目标 Mac 另行安装 Node 或保留源码 checkout。

## 决策

Electron Main 拥有一个自包含 Harness 运行时进程，并使用 `--port 0 --no-open` 启动其随附的 `web` profile。Main 等待既有的 `dsh web:` 就绪行，验证 URL 是回环地址上经过鉴权的 HTTP 地址，然后才创建 BrowserWindow。Renderer 使用常规 Web manifest、动态客户端插件 loader、HTTP RPC 与 SSE 流。Electron 不携带客户端名单、不经 IPC 代理 API 调用，也不暴露 preload 桥。

macOS 应用嵌入既有的 macOS arm64 运行时可执行文件，以及其 ripgrep 与 `node-pty` spawn-helper 伴随程序。开发环境通过仓库的 Node 进程启动源码 CLI；两种布局选择相同的 profile 与参数。打包流程先构建官方客户端环境，再创建运行时；`DSH_ELECTRON_RUNTIME_DIR` 可以复用同一 commit 的已有产物。

Main 把后端发出的 origin 视为唯一的内部导航授权。BrowserWindow 启用沙箱和上下文隔离，拒绝权限请求与非同源导航，并通过操作系统打开外部 HTTP(S) 目标。应用关闭时向后端发送 SIGTERM，等待 5 秒；若其拥有的进程仍未退出，则发送 SIGKILL。

## 考虑过的替代方案

**私有 stdio JSON-RPC 承载层和静态 Renderer 名单。** 这会重复 Web profile 已经负责的传输与组装职责。每次客户端包变更都需要更新桌面名单，桌面承载层还需要单独覆盖流式传输、取消、事件与鉴权。

**在 Electron Main 内运行 Harness。** 把产品运行时加载进 Main 会混合应用权限与 Harness 插件图，也无法复用经过测试的自包含运行时分发。

**加载未经鉴权的固定 localhost 端口。** 固定端口会与并发运行冲突，而未经鉴权的本机服务会让无关页面接触 Harness API。端口 `0` 与 Web profile 既有的一次性 token 同时避免这两类故障。

## 结果

- Web 客户端的增删通过 Host 生成的 manifest 到达桌面应用，无需修改 Electron 代码。
- 桌面进程边界保持可见且可测试：e2e 测试启动真实 Web profile，要求官方 shell 的“New session”控件出现，并检查 Renderer 中的 Node 仍不可用。已经挂载的启动错误视图不算就绪。
- 桌面专属的 Browser、Terminal、深度链接、更新和操作系统集成能力仍属于未来的独立插件或 Main 自有界面；承载层不为它们创造占位 API。
- 首个 macOS 产物仅支持 arm64，未签名且未经公证。
