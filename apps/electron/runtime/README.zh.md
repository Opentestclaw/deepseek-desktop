# @deepseek-ai/dsh-electron-runtime

[English](README.md) | 中文

打包后 Electron 应用使用的纯依赖部署根。打包脚本从该 manifest 运行 `pnpm deploy`，再把生成的 production 依赖闭包复制到应用 resources 目录。本包不包含应用代码，也不会被直接启动。

依赖项选择现有 `dsh` CLI、`desktop` profile bundle，以及从部署树加载该 profile 所需的 peer 依赖闭包。如果打包 profile 新增了无法从部署根到达的运行时依赖，应同步更新本 manifest。

## 模型体验

本包不组装模型输入，只让打包后的子进程能够使用现有桌面 Harness 组合。

#### KV Cache 影响

无。

## 已知限制与后续工作

- 本 manifest 是内部打包输入，不对外发布。
- 当前打包目标为 macOS arm64 与 Windows x64。
- 签名、公证、更新源与发行通道策略不由本部署根负责。
