# @deepseek-ai/dsh-electron

[English](README.md) | 中文

Electron 应用把 DeepSeek Harness 官方 Web 界面打包为 macOS 桌面应用。Electron Main 启动与 Python 运行时包相同的自包含 Harness 运行时，让其 `web` profile 绑定操作系统选择的本机回环端口，并在完整插件树稳定后加载后端输出的鉴权 URL。

```text
Electron Renderer -> loopback HTTP/SSE -> dsh --profile web --port 0 --no-open
```

使用 Node 22.19 或更高版本，在源码 checkout 中运行桌面应用：

```sh
pnpm run dev:electron
```

使用以下命令构建未签名的 macOS arm64 DMG 和 ZIP：

```sh
pnpm run package:electron:mac
```

打包命令先构建官方客户端和 macOS Harness 运行时，再调用 electron-builder。若要复用同一 commit 已生成的运行时，将 `DSH_ELECTRON_RUNTIME_DIR` 指向包含 `deepseek-harness-sdk-runtime-macos-arm64` 及其 `-rg`、`-spawn-helper` 伴随文件的目录。产物写入 `.artifacts/electron/mac-arm64/`。

Renderer 启用上下文隔离和沙箱，禁用 Node 集成与 `<webview>`，且不接收任何 preload API。Main 只允许在后端的准确回环 origin 内导航，把其他 HTTP(S) 链接交给操作系统打开，拒绝权限请求，并在退出前等待有时限的后端清理。就绪解析器会拒绝非回环、未鉴权和格式错误的 URL。

使用以下命令运行聚焦单元测试与真实 Electron 检查：

```sh
pnpm exec vitest run apps/electron/tests/backend.spec.ts apps/electron/tests/runtime.spec.ts
pnpm run test:electron
```

## 模型体验

桌面壳不组装模型输入。官方 Web profile 继续负责模型、提示词、工具、流式传输、审批、持久事件与客户端插件加载。

### KV Cache 影响

无。桌面壳只改变应用承载方式，不改变模型提供方请求。

## 已知限制

- macOS 产物仅支持 arm64，未签名且未经公证。Gatekeeper 可能要求首次打开时显式确认。
- 本次构建不包含 Windows 打包、自动更新、深度链接和桌面专属的浏览器或终端面板。
- 关闭最后一个应用窗口会停止其拥有的 Harness 后端。
