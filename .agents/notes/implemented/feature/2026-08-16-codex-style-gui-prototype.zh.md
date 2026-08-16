# Agent Note: Codex 风格 GUI 原型与第一版 Web 客户端皮肤

Status: implemented

[English](2026-08-16-codex-style-gui-prototype.md) | 中文

## 问题

仓库已有 Web GUI 与 Host/Client RPC 协议，但桌面产品工作需要一个可独立于 carrier 实现评审的具体交互产物。架构记录解释了为什么 GUI surface 消费同一组 Session、projection、approval、question、plan、tool 与 review 事实，却没有展示这些事实如何共存于一个桌面壳中。

Codex 的桌面界面让缺失的产品问题变得具体：一个编码任务不只是聊天记录。它同时包含任务列表、当前 turn、流式 assistant 输出、工具活动、人类阻塞点、文件 review、workspace 状态和设置。没有原型时，实现工作容易过度聚焦 transport 管道，而漏掉 carrier 必须保留的 surface 状态颗粒度。

该原型还需要兼容 Codex Dream Skin 的外部换肤模型。该项目通过本机 CDP 注入、稳定 shell selector，以及只作用于已注册 `data-ds-part` 部件的 Safe CSS 来给 Codex 换肤。想接入同一皮肤生态的桌面 GUI 必须暴露等价 shell 锚点，而不是发明一套无法换肤的 DOM。

## 决策

`apps/web/prototypes/codex-style-client.html` 是桌面 GUI 的静态产品原型，第一版生产皮肤位于现有 Web 客户端包中。原型仍位于生产运行时之外，也不新增已发布路由。Web 客户端皮肤作用于既有 slot owner，而不是复制原型里的本地状态。

该原型在一个客户端中演示这些产品对象：

- 任务列表与任务切换；
- 当前任务 header，包含 mode、model、branch 与 approval profile；
- conversation transcript，包含用户消息、assistant 流式输出、工具卡片、计划评审、审批和问题；
- 无硬框的主线程 chrome，采用常规字重，并包含单行轻量标题、纯文本 assistant 正文、克制的用户气泡、悬浮详情卡与悬浮 composer；
- composer mode 控件，对应 local、worktree 与 cloud 风格执行目标；
- 右侧 details panel，承载 activity、files、review 和 task settings；
- command palette，承载任务局部操作；
- Codex 风格 settings view，包含账户弹出菜单、设置导航、常规权限、外观、语音、配置、个性化、使用情况、插件、浏览器、电脑控制、钩子、连接、Git、环境与已归档聊天页面；
- 插件 Add 菜单与添加插件市场弹窗状态。

实时 Web 客户端和静态原型都暴露与 Codex Dream Skin 兼容的锚点：`.app-shell-left-panel`、`[data-app-shell-main-surface]`、`header[data-app-shell-header-edge-scroll]`、带 `data-testid="home-icon"` 的 home route、`.composer-surface-chrome`、`.thread-scroll-container`、稳定 message 属性，以及适用位置上的 Safe CSS `data-ds-part` 名称。原型还提供一个本地 Dream Skin 预览开关，通过同样的 root 属性和 CSS 变量模拟主题，而不把 Dream Skin 自身打包进来。

第一版 Web 客户端皮肤仅限 `ui-layout`、`ui-sidebar`、`ui-workspace`、`ui-conversation` 和 `client/web` base styles。它让字体、间距、panel 分隔、聊天气泡、composer、任务侧栏与右侧 details chrome 对齐 Codex 风格产物，同时保留现有 Client plugin tree、ApiProxy 方法、Session projections、工具渲染器以及 approval/question/plan 交互。

原型有意保持静态。Electron 复用现有 Client plugin tree、ApiProxy 方法、Session projections、工具渲染器以及 approval/question/plan 交互。原型指导布局和交互流；它不是并行 app 框架、第二套协议或持久状态来源。

## 曾考虑的替代方案

**直接开始写 Electron 代码。** 本步骤不采用，因为当前开放设计问题是产品颗粒度，而不是 Electron 能否承载 renderer。静态 HTML 产物可以在 transport 和打包选择固化前，让评审者点击体验目标 surface。

**像素级复制带 OpenAI 品牌的界面。** 不采用，因为有价值的目标是 Codex 的交互模型，而不是专有品牌或素材。原型可以采用克制的 Codex 风格布局和词汇，但保留 DSH 归属，并避免使用 OpenAI logo 或捆绑专有材料。

**用原型 DOM 替换现有 React 客户端。** 不采用，因为生产 GUI 已经拥有 slot 约定、包拥有的 renderer 与运行时状态来源。第一版 Web 改动把原型的布局语言映射到这些包上，而不是导入静态产物或它的临时状态。

**把 Codex Dream Skin runtime 资源打进原型。** 不采用，因为兼容性应通过 DOM 锚点、root 状态与主题变量来表达。vendoring 外部 injector 会让本仓库跟踪另一个产品的运行时，而不是定义一个兼容的 shell surface。

## 验证

- 静态 HTML 文件可以直接从磁盘打开，并在无后端时演示主要的任务、transcript、decision、details、command palette、theme、account-menu、settings-navigation、plugin-marketplace 与 settings-page 交互。
- Web 客户端暴露 Codex 风格 shell 锚点，并采用同样的常规字重、轻框主布局，且不新增第二个路由或客户端状态仓。
- Dream Skin 已记录的 selector 模型可以识别原型中的 shell main、left panel、header、home route、thread、messages、composer、composer toolbar、project selector 与 dialogs。
- 原型与 `apps/web` 生产入口保持分离，不被 `apps/web/src/main.ts` 或已发布的 Vite build 导入。
- Electron 将真实交互映射到现有 Client plugin 包，并为缺少 Harness provider 的原型入口呈现明确的不可用状态。

## 后果

原型不是实现产物，因此可能偏离生产行为。测试与包 README 拥有真实行为；静态文件在仍能指导产品决策时作为评审与对齐工具保留。常规字重皮肤还依赖颜色与间距对比来维持层级。
