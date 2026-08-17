# @deepseek-ai/dsh-electron-runtime

English | [中文](README.zh.md)

Dependency-only deploy root for packaged Electron applications. The packaging script runs `pnpm deploy` from this manifest and copies the resulting production dependency closure into the application's resources directory. It contains no application code and is not launched directly.

The dependencies select the existing `dsh` CLI, `desktop` profile bundle, and the peer dependency closure required to load that profile from the deployed tree. Update this manifest when the packaged profile gains a runtime dependency that is not already reachable from the deployment root.

## Model Experience

This package does not assemble model input. It only makes the existing desktop Harness composition available to a packaged child process.

#### KV Cache effect

None.

## Known Limitations and Deferred Work

- The manifest is an internal packaging input and is not published.
- Packaging currently targets macOS arm64 and Windows x64.
- Signing, notarization, update feeds, and release-channel policy are outside this deploy root.
