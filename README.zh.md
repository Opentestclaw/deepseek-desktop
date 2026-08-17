# DeepSeek Harness

[English](README.md) | 中文

DeepSeek Harness（`dsh`）是由 [DeepSeek AI](https://deepseek.com) 开发的开源 agent harness（智能体框架）。

它采用**一切皆插件**的架构，并由 [Cordis](https://github.com/cordiverse/cordis) 驱动，其设计参见论文 [_A Programming Paradigm for Spatiotemporal Composability_](https://github.com/cordiverse/paper)。

## 开发者预览

DeepSeek Harness 目前处于 _开发者预览_ 阶段，正在快速迭代。**未来将出现破坏兼容性的变更。**

## 桌面客户端

DeepSeek Desktop 是 Harness 的本地 Electron 客户端。Codex 风格界面运行在沙箱化 Renderer 中，Electron Main 则通过逐行 stdio JSON-RPC 管理现有 `dsh --profile desktop` 后端。界面与 Harness 核心可以独立维护，Web 继续使用 HTTP/WebSocket 传输。

可从 [GitHub Releases](https://github.com/Opentestclaw/deepseek-desktop/releases) 下载未签名的 macOS Apple Silicon 或 Windows x64 预览构建，也可按下方命令从源码运行。

### 工作区

![DeepSeek Desktop 工作区，包含新会话输入区与工作区侧栏](assets/deepseek-desktop-overview.png)

全新本地 profile 会显示空工作区界面；只有用户创建或选择后，才会出现会话与项目目录。

### 设置

![DeepSeek Desktop 的 Agent 预设、权限、语言与外观设置](assets/deepseek-desktop-settings.png)

设置中心直接呈现已装配的 Harness 插件，不另行维护一套桌面端配置模型。

## 功能

- **工作区与会话：**在本地项目目录间创建、切换、搜索、重命名、fork 和归档任务。
- **Agent 交互：**查看流式消息与推理内容、工具卡片和计划，处理审批与结构化提问，对提示词排队并取消正在执行的工作。
- **项目上下文：**通过原生目录选择器选取目录，并在同一会话中处理文件、交付物、目标、后台任务和 subagent。
- **模型与控制：**配置模型提供方、Agent 预设、权限、凭据、主题、语言与当前插件清单。
- **持久化本地状态：**恢复会话历史，在传输中断后重新连接并同步，并从受监督的后端重启中恢复。
- **受限桌面桥接：**Renderer 只能使用类型化白名单 Preload 操作，不能直接访问 Node.js、文件系统或进程。

未安装对应 Harness 提供方的原型入口会保留并明确显示不可用原因，不会展示模拟的账号、云端、计费、设备、插件市场、审查、浏览器控制或更新数据。架构、开发、打包、安全约束与当前限制详见 [Electron 客户端指南](apps/electron/README.md)。

## 运行

### 通过 `npm` 运行

安装 `Node.js`，然后运行：

```sh
npx @deepseek-ai/dsh web
```

该命令会启动 Web UI，默认地址为 `http://127.0.0.1:3080`。详见 [Web UI 指南](docs/user/guide/index.md)。

### 从源码运行

如需从仓库源码运行：

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run build
pnpm dsh web
```

## 社区与支持

- 欢迎通过 [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions) 提交反馈或 bug 报告。
- 为你的插件仓库添加 [`dsh-plugin`](https://github.com/topics/dsh-plugin) 话题，便于被发现。
- 欢迎加入 DeepSeek Harness 企微群：扫码添加企微小助手并填写入群问卷，完成后小助手会邀请你入群。

<table>
  <thead>
    <tr>
      <th align="center">企微小助手</th>
      <th align="center">入群问卷</th>
      <th align="center">微信公众号</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><img src="assets/community-wecom-assistant.png" alt="DeepSeek Harness 企微小助手二维码" width="180" height="180"></td>
      <td align="center"><a href="https://trtgsjkv6r.feishu.cn/share/base/form/shrcnIt5twSVdLGD52KJBckGCgg"><img src="assets/community-wecom-survey.png" alt="DeepSeek Harness 入群问卷二维码" width="180" height="180"></a></td>
      <td align="center"><img src="assets/community-wechat-official-account.png" alt="DeepSeek Harness 团队微信公众号二维码" width="180" height="180"></td>
    </tr>
  </tbody>
</table>

## 参与贡献

参见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 开发

请先阅读[开发指南](docs/development.md)与[架构文档](docs/architecture.md)。

面向 agent：请遵循 [AGENTS.md](AGENTS.md)。

## 许可证

[MIT](LICENSE)

第三方依赖及其许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
