# Agent Note: Electron stdio ApiProxy 载体与静态 Client 组合

Status: implemented

[English](2026-08-16-electron-stdio-apiproxy-carrier.md) | 中文

## Problem

浏览器应用已经把 GUI 业务消息与 HTTP、WebSocket 承载分离，但 Electron 应用具有不同的所有权与安全要求。复用 Web server 会给本地父子进程增加端口、静态服务、浏览器信任策略、运行时 Client bundle 分发与 HMR。把 Harness 包嵌入 Electron Main 则会合并应用与 agent 生命周期，并创建第二套后台组合。Renderer 不能仅因为运行在用户机器上就获得 Node、进程、文件系统或任意 IPC 权限。

仓库还存在自动化 JSON-RPC 协议。其外部 method 集与兼容策略并不表达 ApiProxy 四类消息、交互响应、双事件流或 Typert Connection 调用。复用其 server 或加入 GUI 专用 method 会耦合两个独立消费方，让后续兼容决策含混不清。

## Decision

`apps/electron` 拥有独立 Main、Preload 与 Renderer 入口。开发时，Main 使用仓库 Node 可执行文件，通过 `child_process.spawn` 启动现有 CLI 并传入 `--profile desktop`。未签名发行物则在 resources 目录携带同一 CLI 与 profile 的 production-only 已部署依赖闭包，Main 让打包内的 Electron 可执行文件以 Node 模式启动它。该命令为 CLI 现有的纯配置 profile watcher 加入 `--expose-internals`；desktop bundle 仍关闭共享模块重载与 Client HMR。两条路径都不会导入或装配第二套 Harness runtime，打包目标也不需要仓库检出或另行安装 Node。`desktop` profile 在 `dsh-base` 上叠加 `dsh-desktop-app`。该 bundle 装配现有 GUI 服务、ApiProxy、Host Connection runner、工作区与原生目录支持、设置、凭据、投影和 agent preset，再加入 `dsh-host-stdio-jsonrpc`，同时排除 Web Server、静态资源、WebSocket、模块与 Client HMR，以及服务端分发的 Client bundle。

进程对在真实 stdin/stdout pipe 上使用逐行 JSON-RPC 2.0。协议版本 1 要求先调用 `initialize`，在客户端 `{ min, max }` 范围与服务端修订之间协商交集。结果标识双方，并声明直接 ApiProxy method、`mux` 与 `host` 通知以及通用 Connection RPC。无交集时返回 JSON-RPC error `-32001`。

每个 `RpcMethodMap` key 都是 JSON-RPC method，params 与结果保留完整 `ClientRequest`、`ServerResponse` envelope。`api.respond` 保留 `ClientResponse` 并返回 `RpcReceipt`；`connection.call` 承载 `{ channel, endpoint, request }`；`events.mux` 与 `events.host` 保留完整 `ServerRequest` envelope。`$/cancelRequest` 中止匹配操作。`shutdown` 在退出前写出响应，stdin EOF 执行相同清理。ApiProxy 业务失败仍位于 `RpcResult` 内；JSON-RPC error 只用于分帧、初始化兼容、method 选择、传输参数与载体内部问题。

Host Connection 服务在 HTTP Fetch handler 之外拥有一个传输无关的本地分发方法。两条路径选择同一已注册 Typert handler，保留唯一 method 注册表。stdio 包不导入或扩展自动化 SDK server。

stdout 只包含协议 frame，stderr 包含诊断。入站 frame bytes 与排队 stdout bytes 都是可配置上限。server 拒绝重复在途 id、超限或非法 frame，串行写出并遵守 stream 背压；关闭时中止在途调用与双事件流，再请求 CLI launcher 退出。Electron Main 另行限制保留的 stderr，关联请求，转发取消与事件通知，把断线报告给两个 Client stream，并以最高十秒的指数延迟重启异常退出的子进程。优雅关闭以 TERM、KILL 依次兜底。

Preload 只暴露固定类型化操作：ApiProxy 调用与响应、Connection 调用、两个订阅、原生目录选择、打开本地路径和窗口控制。订阅回调不会收到 `IpcRendererEvent`。Main 校验发送 WebContents、frame origin、method 与 params。BrowserWindow 启用 context isolation 与 sandbox，关闭 Node integration 和 webview，拒绝导航与新窗口，只把已验证 HTTP(S) 链接交给操作系统。

共享 Client connection 插件检测 Preload bridge 后选择 `DesktopApiClient`；Web 保留 HTTP/WebSocket 载体。两者都进入现有 `ConnectionController → SessionManager → Session` 生命周期。`AppWebEntry` 接受可注入 manifest 与静态模块表。Web 省略它们并保留 Host 生成的图；Electron 提供构建期本地清单，不执行从子进程收到的 UI JavaScript。Codex 风格 UI 与 Dream Skin 锚点继续作为表现与扩展表面；原型中的不可用目的地显示缺失依赖，而不是模拟状态。

Renderer Content Security Policy 禁止动态代码生成。共享 Loader 只在带表达式的配置请求求值时创建 `!!js` evaluator；Electron 的静态图不包含表达式，也不执行该 evaluator。

本决策扩展 [GUI 分层与 RPC 协议](2026-07-19-gui-layering-and-rpc-protocol.md)和 [Web Client 架构](2026-07-19-gui-web-client-architecture.md)。这些记录继续保持 active，因为其 ApiProxy 语义、Client 对象模型、加载规则和 Web 专属取舍仍分别治理对应代码。

## Verification

协议测试覆盖兼容与不兼容初始化、通过共享方法表执行的全部直接 ApiProxy 分发路径、method/envelope 不一致、业务与传输错误、响应 receipt、Connection 调用、取消、双事件流、重复 id、坏帧与超限 frame、EOF 和 shutdown。真实子进程测试不使用外部模型 key，让 `dsh --profile desktop` 连接仓内本地 mock 模型，执行初始化、会话列表/创建/历史、分块模型结果、取消挂起 turn、一个 Typert remote、一个响应 receipt 与 shutdown，并断言 stdout 纯净且组合中没有 Web 与 Client 交付 row。

Client 测试覆盖 unary 调用、双事件订阅、响应转发、通用 Connection 调用与经 Preload 载体传播 AbortSignal。Main 与 Preload 测试覆盖顶层 frame sender/origin 校验、全部 IPC 参数族、请求关联、已验证通知转发、子进程故障后的延迟重启、有界 stderr 保留、TERM/KILL 关闭兜底、精确 IPC allowlist、事件对象隔离，以及开发与打包运行时的精确解析。无密钥 Renderer 快照固定了可用载体卡片和全部七个不可用入口。Electron Playwright 冒烟检查 context isolation、严格 CSP 启动、精确 bridge 清单、真实 profile 调用和不可用能力页。打包验证先在应用外启动已部署后台，再让未压缩 macOS 应用连接该后台，并检查两个目标归档都包含应用和已部署 CLI。Windows 执行仍由 Windows CI 负责。

## Alternatives considered

**复用 Web Server 并让 Electron 指向 localhost。** 这会保持浏览器 build 不变，但给进程内应用增加端口、DNS rebinding 策略、HTTP/WebSocket 生命周期、静态资源、动态 Client bundle 分发与 HMR。原生操作也会留在浏览器 origin 策略之后，而不是由 Preload allowlist 管理。

**把 Harness 嵌入 Electron Main。** 这会消除进程分帧，却把 agent 故障与 teardown 耦合到 GUI 进程，无法独立重启，并且不再复用 CLI 与 profile，而是产生第二套应用组合。

**扩展自动化 SDK JSON-RPC server。** 二者虽然都使用 JSON-RPC 分帧，但 method、envelope、兼容消费方、stream 与错误语义都不同。共享 server 会让 SDK 承载 GUI 专属表面，并复制 ApiProxy 定义。

**使用 `utilityProcess.fork`。** 桌面协议需要真实可写 stdin pipe，并以明确 Node 可执行文件启动现有 TypeScript CLI。`child_process.spawn` 直接提供这些进程 handle 与可预测的 signal 控制。

**从子进程加载 Client 插件 bundle。** 这会保留 Web 的运行时图来源，却让本地后台成为 UI 代码供应方。静态 Electron 清单可在构建时审查，并让代码执行退出进程协议。

**安装后要求系统 Node 与仓库检出。** 这会让名义上的桌面发行物依赖开发环境，并允许 workspace 状态改变其后台。已部署 production 闭包配合打包内 Electron 可执行文件，能提供归应用所有的子进程运行时，同时不把后台嵌入 Main。

## Consequences

Electron 与 Harness 可以独立故障、重启和演进，而 GUI 业务行为仍由唯一 ApiProxy 与 Client 对象模型负责。Renderer 只获得小而可审计的原生表面，桌面 Host 也不包含 Web server。协议演进现在需要显式版本协商与测试；新增本地 Client 插件时，还必须同步更新 Electron 清单与包依赖。开发启动必须构建仓库库文件；打包则必须为每个目标物化并携带完整 production 依赖闭包。首次构建某个目标时还要取得对应 Electron 与 builder 二进制。当前可生成 macOS arm64 DMG/ZIP 与 Windows x64 NSIS/ZIP 开发产物；签名、公证、更新与不可用产品能力仍是独立项目。
