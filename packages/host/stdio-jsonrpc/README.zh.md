# @deepseek-ai/dsh-host-stdio-jsonrpc

[English](README.md) | 中文

Electron 开发客户端的 Host 载体。它在进程 stdin/stdout 上以逐行 JSON-RPC 2.0 承载现有 GUI `ApiProxy` 和 Connection RPC。该协议独立于 `@deepseek-ai/dsh-sdk-jsonrpc-server`；后者的自动化方法与兼容性保持不变。

首个请求是 `initialize`，包含客户端身份和 `{ min, max }` 协议范围。版本 1 返回选定版本、服务端身份、全部直接 `RpcMethodMap` 方法名、`mux` 与 `host` 事件流，以及通用 Connection RPC 支持。范围无交集时返回传输错误 `-32001`。

初始化后：

- 每个 `RpcMethodMap` key 都直接作为 JSON-RPC method，params 与结果保留完整 `ClientRequest`、`ServerResponse` envelope。
- `api.respond` 承载 `ClientResponse` 并返回 `RpcReceipt`。
- `connection.call` 承载 `{ channel, endpoint, request }`；共享 Host Connection 分发器直接选择独立 channel 或 Typert `/api` interceptor，不复制 HTTP 专属策略。
- `events.mux` 与 `events.host` 是服务端通知，params 保留完整 `ServerRequest` envelope。
- `$/cancelRequest` 中止匹配的在途操作。
- `shutdown` 与 stdin EOF 都会关闭流、中止工作、刷新有序 writer，并请求 launcher 退出。

ApiProxy 业务失败仍是 `RpcResult` 值。JSON-RPC error 只用于非法 JSON 或 frame、协议不兼容、未知 method、非法传输参数和载体内部失败。stdout 只包含协议 frame；显式诊断写入 stderr。

`maxFrameBytes` 限制单条入站 UTF-8 行，`maxQueuedBytes` 限制等待 stdout 背压的序列化输出。writer 保序，重复在途 id 会被拒绝，坏帧与超限输入不会进入业务分发；销毁时会中止双事件流和全部待处理请求。

## 模型体验

无。该载体只传输已经定义的 GUI 请求与事件，不组装模型请求。

#### KV Cache 影响

无。

## 已知限制与后续工作

- 协议版本 1 选择一个固定修订，不支持按能力降级协商。
- 该载体假定双方是已经认证的本地父子进程关系，不提供网络认证机制。
- 入站 frame 会按行缓冲到 `maxFrameBytes`；若要在不降低附件 payload 上限的前提下降低内存占用，需要采用其他分帧格式。
