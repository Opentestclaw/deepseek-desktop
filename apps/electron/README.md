# @deepseek-ai/dsh-electron

English | [中文](README.zh.md)

Electron client for DeepSeek Harness. It keeps Electron window and process ownership in this application while loading the existing Client plugin tree and starting the existing `dsh` CLI as a child process.

```text
Renderer -> sandboxed Preload API -> Electron Main -> stdio JSON-RPC -> dsh --profile desktop
```

Run it from the repository root after installing dependencies:

```sh
pnpm run dev:electron
```

The development launcher builds the Host and Client libraries, builds Main and Preload, starts the Renderer Vite server, and passes the current Node executable and repository root to Main. Main starts `apps/cli/src/bin.ts --profile desktop` with that Node executable, completes protocol initialization, correlates requests, forwards both event streams, propagates cancellation, and restarts an unexpectedly exited child with bounded exponential delay. Shutdown asks the child to flush its response and exit before using TERM and KILL fallbacks.

Build unsigned development distributions from the repository root. `package:electron:mac` produces the macOS arm64 DMG and ZIP, `package:electron:win` produces the Windows x64 NSIS installer and ZIP, and `package:electron` builds both targets from one prepared runtime.

```sh
pnpm run package:electron:mac
pnpm run package:electron:win
pnpm run package:electron
```

Artifacts are written below `.artifacts/electron/`. The macOS application bundle and Windows executable use the black DeepSeek Harness mark from `apps/web/public/favicon.svg`; electron-builder converts that shared source to each platform's native icon format. A packaged application includes a production-only `pnpm deploy` closure for the existing CLI and `desktop` profile under its resources directory. Main runs that closure with the packaged Electron executable in Node mode, so the target machine does not need a repository checkout or a separate Node installation. The application still supervises a child process and does not bundle Harness into Main.

The Renderer uses the shared `AppWebEntry` shell with a build-time local plugin roster. The Web application still reads its Host-generated manifest; Electron neither downloads nor executes Client JavaScript from the child. `desktop-capabilities.tsx` occupies the shared settings slot and states which prototype destinations need capabilities that are not present instead of rendering sample accounts, usage, devices, marketplace installs, review results, automation, or update data. Dream Skin data attributes remain stable extension anchors; actual feature composition still uses the Client slot registry.

The preload exports only typed `api`, `rpc`, `events`, `native`, and `window` operations with fixed IPC channel names. It never exposes `ipcRenderer`, Node, filesystem APIs, or process creation, and event callbacks receive only validated `ServerRequest` data. Main checks the sender WebContents, frame origin, method name, and request schema for every IPC call. The BrowserWindow enables context isolation and sandboxing, disables Node integration and webviews, refuses navigation and new windows, and opens only validated HTTP(S) external links through the operating system.

Run the real Electron smoke with:

```sh
pnpm run test:electron
```

The test requires the Electron binary installed by its package lifecycle script. It validates Renderer isolation, the exact preload surface, a real `session.list` through the `desktop` profile, and the explicit unavailable-feature settings page.

## Model Experience

The application does not assemble model input. Once a session starts, the mounted Harness plugins own model selection, prompts, tools, streaming, approvals, and durable events exactly as they do for Web.

#### KV Cache effect

None; switching the GUI carrier does not alter provider requests.

## Known Limitations and Deferred Work

- The generated distributions are unsigned development artifacts. macOS signing and notarization, Windows code signing, update feeds, and release channels are not configured.
- Main and Preload are rebuilt when the development launcher starts; only the Renderer receives Vite hot updates during that run.
- Installing dependencies and packaging a target require network access the first time their Electron and builder binaries are downloaded.
- Cloud/worktree execution, account and billing, voice and devices, marketplace installation, full Git/PR review, Browser/Computer Control, and application updates remain unavailable until their capability providers exist.
