# @deepseek-ai/dsh-host-stdio-jsonrpc

English | [中文](README.zh.md)

Host carrier for the Electron development client. It presents the existing GUI `ApiProxy` and Connection RPC over line-delimited JSON-RPC 2.0 on process stdin/stdout. This is a separate protocol from `@deepseek-ai/dsh-sdk-jsonrpc-server`, whose automation methods and compatibility remain unchanged.

The first request is `initialize`, with client identity and a `{ min, max }` protocol range. Version 1 returns the selected version, server identity, all direct `RpcMethodMap` method names, the `mux` and `host` event streams, and generic Connection RPC support. Non-overlapping ranges fail with transport error `-32001`.

After initialization:

- Every `RpcMethodMap` key is a JSON-RPC method whose params and result retain the complete `ClientRequest` and `ServerResponse` envelopes.
- `api.respond` carries `ClientResponse` and returns `RpcReceipt`.
- `connection.call` carries `{ channel, endpoint, request }`; the shared Host Connection dispatcher selects dedicated channels or the Typert `/api` interceptor without HTTP-specific policy duplication.
- `events.mux` and `events.host` are server notifications whose params retain the complete `ServerRequest` envelope.
- `$/cancelRequest` aborts the matching in-flight operation.
- `shutdown` and stdin EOF close streams, abort work, flush the ordered writer, and ask the launcher to exit.

ApiProxy business failures remain `RpcResult` values. JSON-RPC errors are reserved for invalid JSON or frames, incompatible protocol versions, unknown methods, invalid transport params, and internal carrier failure. Stdout contains protocol frames only; explicit diagnostics use stderr.

`maxFrameBytes` bounds one inbound UTF-8 line and `maxQueuedBytes` bounds serialized output awaiting stdout backpressure. The writer is ordered, duplicate in-flight ids are rejected, malformed and oversized input cannot enter business dispatch, and teardown aborts both event streams and every pending request.

## Model Experience

None, as the carrier transports already-defined GUI requests and events and does not assemble a model request.

#### KV Cache effect

None.

## Known Limitations and Deferred Work

- Protocol version 1 selects one fixed revision; it has no per-capability downgrade negotiation.
- The carrier assumes an authenticated local child-process relationship. It is not a network authentication mechanism.
- Inbound frames are buffered by line up to `maxFrameBytes`; lowering memory use without reducing supported attachment payloads requires a different framing format.
