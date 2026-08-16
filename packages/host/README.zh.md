# host/ — GUI 宿主侧

[English](README.md) | 中文

dsh GUI 的 Host 侧：共享 API 网关、Web HTTP 载体、桌面 stdio 载体与 Host 侧原生 adapter。Client 包位于 [`client/`](../client/README.md)；[`apps/cli`](../../apps/cli/README.md) 为 [`apps/web`](../../apps/web/) 或 [`apps/electron`](../../apps/electron/)启动选定 profile。这些全是**产品**包。

| 包 | 职责 | ctx key |
|---|---|---|
| [`apiproxy/`](apiproxy/README.md) | 共享宿主 API 网关和协议约定 | `ctx.apiProxy` |
| [`webserver/`](webserver/README.md) | HTTP 路由载体 | `ctx.webServer` |
| [`stdio-jsonrpc/`](stdio-jsonrpc/README.md) | 经进程 stdio 承载桌面 ApiProxy 与 Connection | 消费 `ctx.apiProxy`；安装本地 Connection 分发 |
| [`frontend-static/`](frontend-static/README.md) | 占据 webserver 回退席位的 SPA dist 服务器 | 消费 `ctx.webServer` |
| [`directory-picker/`](directory-picker/README.md) | 工作区目录选择 seam | `ctx.directoryPicker` |
| [`directory-picker-native/`](directory-picker-native/README.md) | 原生目录选择器后端和浏览器交互 | 注册 `ctx.directoryPicker` |
| [`directory-picker-browse/`](directory-picker-browse/README.md) | 应用内目录浏览器后端和交互 | 注册 `ctx.directoryPicker` |
| [`directory-picker-auto/`](directory-picker-auto/README.md) | 宿主自适应选择器组合 | 挂载一个后端 |
| [`plugin-inventory/`](plugin-inventory/README.md) | 当前 Loader 条目的只读投影 | Remote `pluginInventory/list` |

`apiproxy` 保持传输无关；[`client/connection`](../client/connection/README.md) 选择浏览器 HTTP/WebSocket 或 Electron Preload 载体。选择器实现可在共享 seam 后互相替换。

子系统参考：[web-server.md](../../docs/subsystems/web-server.md) 与 [workspace.md](../../docs/subsystems/workspace.md)（选择器 seam）。
