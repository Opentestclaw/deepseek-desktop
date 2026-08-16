# @deepseek-ai/dsh-desktop-app

[English](README.md) | 中文

随内置 `desktop` profile 叠加在 `@deepseek-ai/dsh-base` 上的 Host bundle。它装配现有 GUI 业务服务、ApiProxy、Typert Connection runner、工作区与原生目录支持、设置与凭据、会话投影，并通过 agent preset 提供目标、任务、子代理、审批与提问，同时加入 `@deepseek-ai/dsh-host-stdio-jsonrpc`。

该 bundle 明确禁用 HMR，并且不装配 Web Server、WebSocket、静态资源、Host 生成的 Client manifest 或服务端 Client bundle。UI 代码归 `apps/electron` 所有；子进程仍是一棵普通 Harness 插件树。

查看解析后的组合：

```sh
pnpm dsh --profile desktop --dump-config
```

该 profile 沿用正常 Harness home、profile patch、设置文档、凭据引用、持久化路径和 agent-preset 组合。`session-query-sqlite` 保持内存后端，只有消费方需要时才打开，符合开发客户端范围。

## 模型体验

间接影响，路径是插入的配置项与选定 agent preset：各插件包分别拥有自己的模型可见效果，这个 patch 清单载体本身不贡献模型上下文。

#### KV Cache 影响

除所选 preset 的正常行为外无额外影响。

## 已知限制与后续工作

- 该 bundle 面向本地 Electron 子进程，不认证远程调用方。
- 它没有 Web 或自动化 SDK 入口；两者继续使用各自独立的 profile 与协议。
- 安装包与应用更新服务不属于该 Host 组合。
