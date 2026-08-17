# Agent Note: Electron stdio ApiProxy carrier and static Client composition

Status: implemented

English | [中文](2026-08-16-electron-stdio-apiproxy-carrier.zh.md)

## Problem

The browser application already separates GUI business messages from HTTP and WebSocket carriage, but an Electron application has different ownership and security requirements. Reusing the Web server would add ports, static serving, browser trust policy, runtime Client bundle delivery, and HMR to a local parent/child process pair. Embedding Harness packages in Electron Main would instead join application and agent lifecycles and create a second backend assembly. The Renderer must not gain Node, process, filesystem, or arbitrary IPC access merely because it runs on the user's machine.

The repository also has an automation JSON-RPC protocol. Its external method set and compatibility policy do not represent the four ApiProxy message kinds, interactive responses, dual event streams, or Typert Connection calls. Sharing its server or adding GUI-only methods would couple two independent consumers and make future compatibility decisions ambiguous.

## Decision

`apps/electron` has independent Main, Preload, and Renderer entries. In development, Main starts the existing CLI through `child_process.spawn` with the repository's Node executable and `--profile desktop`. An unsigned distribution carries a production-only deployed dependency closure for the same CLI and profile in its resources directory; Main starts it with the packaged Electron executable in Node mode. That command includes `--expose-internals` for the CLI's existing configuration-only profile watcher; the desktop bundle still disables shared module reload and Client HMR. Neither path imports or assembles a second Harness runtime, and a packaged target needs neither a repository checkout nor a separate Node installation. The `desktop` profile layers `dsh-desktop-app` over `dsh-base`. That bundle composes the existing GUI services, ApiProxy, Host Connection runner, workspace and native-directory support, settings, credentials, projections, and agent presets with `dsh-host-stdio-jsonrpc`, while omitting Web Server, static assets, WebSocket, module and Client HMR, and server-delivered Client bundles.

The process pair uses line-delimited JSON-RPC 2.0 on real stdin/stdout pipes. Protocol version 1 requires `initialize` first and negotiates the intersection of the client's `{ min, max }` range with the server revision. The result identifies both peers and advertises direct ApiProxy methods, `mux` and `host` notifications, and generic Connection RPC. No overlap is JSON-RPC error `-32001`.

Each `RpcMethodMap` key is a JSON-RPC method and retains the complete `ClientRequest` and `ServerResponse` envelopes as params and result. `api.respond` retains `ClientResponse` and returns `RpcReceipt`; `connection.call` carries `{ channel, endpoint, request }`; `events.mux` and `events.host` retain complete `ServerRequest` envelopes. `$/cancelRequest` aborts the matching operation. `shutdown` writes its response before exit, and stdin EOF performs the same cleanup. ApiProxy business failures stay inside `RpcResult`; JSON-RPC errors are limited to framing, initialization compatibility, method selection, transport params, and carrier internals.

The Host Connection service owns one transport-neutral local dispatch method beside its HTTP Fetch handler. Both paths select the same registered Typert handler and preserve one method registry. The stdio package does not import or extend the automation SDK server.

Stdout contains protocol frames only and stderr contains diagnostics. Inbound frame bytes and queued stdout bytes are configured limits. The server rejects duplicate in-flight ids and oversized or malformed frames, serializes writes, honors stream backpressure, aborts in-flight calls and both event streams during close, and asks the CLI launcher to exit. Electron Main independently bounds retained stderr, correlates requests, forwards cancellation and event notifications, reports connection loss to both Client streams, and restarts unexpected exits with exponential delay capped at ten seconds. Graceful shutdown falls back to TERM and then KILL.

Preload exposes only fixed typed operations for ApiProxy calls and responses, Connection calls, two subscriptions, native directory selection, opening a local path, and window controls. Subscription callbacks do not receive `IpcRendererEvent`. Main validates the sender WebContents, frame origin, method, and params. The BrowserWindow enables context isolation and sandboxing, disables Node integration and webviews, denies navigation and new windows, and sends only validated HTTP(S) links to the operating system.

The shared Client connection plugin detects the preload bridge and selects `DesktopApiClient`; Web keeps its HTTP/WebSocket carrier. Both feed the existing `ConnectionController → SessionManager → Session` lifecycle. `AppWebEntry` accepts an injected manifest and static module table. Web omits them and retains its Host-generated graph; Electron supplies a build-time local roster and never executes UI JavaScript received from the child. The Codex-style UI and Dream Skin anchors remain presentation and extension surfaces, while unavailable prototype destinations render their missing dependencies rather than sample state.

The Renderer Content Security Policy forbids dynamic code generation. The shared Loader creates its `!!js` expression evaluator only when an expression-bearing configuration requests it; Electron's static graph contains no expressions and does not execute that evaluator.

This decision extends the [GUI layering and RPC protocol](2026-07-19-gui-layering-and-rpc-protocol.md) and [Web Client architecture](2026-07-19-gui-web-client-architecture.md). Those records remain active because their ApiProxy semantics, Client object model, loading rules, and Web-specific trade-offs continue to govern their respective code.

## Verification

Protocol tests cover compatible and incompatible initialization, every direct ApiProxy dispatch path through the shared method table, method/envelope disagreement, business and transport errors, response receipts, Connection calls, cancellation, both event streams, duplicate ids, malformed and oversized frames, EOF, and shutdown. A real child-process test starts `dsh --profile desktop` against the local mock model without an external key and exercises initialization, session list/create/history, a chunked model result, cancellation of a stalled turn, a Typert remote, a response receipt, and shutdown while asserting stdout purity and the absence of Web and Client-delivery rows.

Client tests exercise unary calls, both event subscriptions, response forwarding, generic Connection calls, and AbortSignal propagation through the preload carrier. Main and Preload tests cover top-frame sender/origin validation, all IPC parameter families, request correlation, validated notification forwarding, delayed restart after a child failure, bounded stderr retention, TERM/KILL shutdown fallback, the exact IPC allowlist, event-object isolation, and exact development and packaged runtime resolution. A keyless Renderer snapshot pins the supported carrier card and all seven unavailable destinations. The Electron Playwright smoke checks context isolation, strict-CSP startup, the exact bridge inventory, a real profile call, and the unavailable-capability page. Packaging verification boots the deployed backend before it enters an application, launches the unpacked macOS application against that backend, and inspects both target archives for the application and deployed CLI. Windows execution remains a Windows CI responsibility.

## Alternatives considered

**Reuse Web Server and point Electron at localhost.** This keeps the browser build unchanged but adds a port, DNS-rebinding policy, HTTP/WebSocket lifecycle, static assets, dynamic Client bundle delivery, and HMR to a process-local application. It also leaves native operations behind a browser-origin policy rather than the preload allowlist.

**Embed Harness in Electron Main.** This removes process framing but couples agent failures and teardown to the GUI process, prevents independent restart, and creates a second application assembly instead of using the CLI and profiles.

**Extend the automation SDK JSON-RPC server.** Both use JSON-RPC framing, but their methods, envelopes, compatibility consumers, streams, and error semantics differ. Sharing a server would make the SDK carry GUI-only surface area and duplicate ApiProxy definitions.

**Use `utilityProcess.fork`.** The desktop protocol requires a real writable stdin pipe and launches the existing TypeScript CLI with an explicit Node executable. `child_process.spawn` directly provides those process handles and predictable signal control.

**Load Client plugin bundles from the child.** This preserves Web's runtime graph source but turns a local backend into a UI code supplier. A static Electron roster is reviewable at build time and keeps code execution out of the process protocol.

**Require a system Node and repository checkout after installation.** This would make a nominal desktop distribution depend on the development environment and let workspace state change its backend. A deployed production closure plus the packaged Electron executable gives the child an application-owned runtime without embedding it in Main.

## Consequences

Electron and Harness can fail, restart, and evolve independently while GUI business behavior remains in one ApiProxy and one Client object model. The Renderer has a small auditable native surface and the desktop Host contains no Web server. Protocol evolution now requires explicit version negotiation and tests, and adding a local Client plugin requires updating the Electron roster as well as its package dependencies. Development startup must build repository libraries, while packaging must materialize and carry the complete production dependency closure for each target. The first build of a target must obtain its Electron and builder binaries. macOS arm64 DMG/ZIP and Windows x64 NSIS/ZIP development artifacts are available; signing, notarization, updates, and unavailable product capabilities remain separate projects.
