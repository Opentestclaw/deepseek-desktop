# @deepseek-ai/dsh-electron

English | [中文](README.zh.md)

The Electron application packages the official DeepSeek Harness Web surface as a macOS desktop application. Electron Main starts the same self-contained Harness runtime shipped by the Python runtime package, asks its `web` profile to bind an operating-system-selected loopback port, and loads the authenticated URL printed after the complete plugin tree settles.

```text
Electron Renderer -> loopback HTTP/SSE -> dsh --profile web --port 0 --no-open
```

Run the desktop application from a source checkout with Node 22.19 or later:

```sh
pnpm run dev:electron
```

Build the unsigned macOS arm64 DMG and ZIP with:

```sh
pnpm run package:electron:mac
```

The packaging command builds the official client and macOS Harness runtime before invoking electron-builder. To reuse a runtime produced from the same commit, point `DSH_ELECTRON_RUNTIME_DIR` at a directory containing `deepseek-harness-sdk-runtime-macos-arm64` and its `-rg` and `-spawn-helper` companion files. Artifacts are written below `.artifacts/electron/mac-arm64/`.

The Renderer enables context isolation and sandboxing, disables Node integration and `<webview>`, and receives no preload API. Main accepts navigation only within the backend's exact loopback origin, sends other HTTP(S) links to the operating system, rejects permission requests, and waits for bounded backend teardown before exiting. The readiness parser rejects non-loopback, unauthenticated, and malformed URLs.

Run the focused unit and real Electron checks with:

```sh
pnpm exec vitest run apps/electron/tests/backend.spec.ts apps/electron/tests/runtime.spec.ts
pnpm run test:electron
```

## Model Experience

The desktop shell does not assemble model input. The official Web profile continues to own models, prompts, tools, streaming, approvals, durable events, and client plugin loading.

### KV Cache effect

None. The desktop shell changes the application carrier without changing provider requests.

## Known Limitations

- The macOS artifact is arm64-only, unsigned, and not notarized. Gatekeeper may require an explicit first-open confirmation.
- Windows packaging, automatic updates, deep links, and desktop-only browser or terminal panes are not included in this build.
- Closing the last application window stops the owned Harness backend.
