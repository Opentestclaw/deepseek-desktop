# Agent Note: 原生 Codex Dream Skin 主题包

Status: implemented

[English](2026-08-21-native-dream-skin-theme-packages.md) | 中文

## 问题

只有稳定的 `data-ds-part` 名称还不能让 DeepSeek Harness 用户选择 Codex Dream Skin 主题包。上游 launcher 与 CDP injector 面向签名后的 Codex 应用及其 renderer 生命周期；采用该进程会绕过 Client 插件树，也无法支持普通 Harness Web renderer。

主题 ZIP 会跨越文件、压缩包、持久存储、CSS 与图片信任边界。加载任意 CSS 或信任曾导入 IndexedDB 的记录，可能让持久输入逃离预期表现元素。

## 决策

`ui-theme` 把公开的 Dream Skin schema-version-1 包格式实现为原生 Client 功能。“外观”行可导入一个 ZIP 或恢复项目皮肤。它接受 ZIP 根目录或一个顶层目录中的三文件简化包与正式 manifest 包，限制压缩与解压体积，移除可选包裹目录后仍要求扁平的注册 payload，校验 UTF-8 与 JSON、图片签名、正式 manifest 的字节数与 SHA-256，并且只编译已注册的 Safe CSS selector、state、property、variable 和不引用资源的 value。适配器忽略 `manifest.sig`；它验证 payload 完整性，但不声称 publisher 身份可信。

原始已校验 ZIP 保存在 renderer 本地 IndexedDB 中。启动时会再次解析，随后才发布 Dream Skin 快照，因此持久字节不会直接成为受信表现状态。内置 `light`／`dark`／`system` 继续作为 Host 支撑的配色偏好；Dream Skin 是独立的 renderer 本地表现层，导入它不会改写该偏好。

`ui-layout` 继续是唯一 DOM 写入方。`ThemePresenter` 会解析主题请求的浅色或深色基底，安装展示转换器自有的 root 与 body 属性、图片与颜色变量及一张 Safe CSS 样式表，并在恢复或 dispose（资源释放）时全部撤回。静止的 `dream-skin.css` 桥接只在已校验主题包启用时让 shell 元素呈半透明。生产组件暴露已注册的 `app-shell`、`sidebar`、`main`、`header`、`home`、`home-hero`、`project-list`、`thread`、`message`、`composer`、`composer-toolbar` 与 `dialog` 部件；`root` 映射到 document element。

## 验证

解析器测试覆盖简化包、单目录包装、正式 manifest 完整性以及被拒绝的 selector、value 和额外文件。运行时与展示转换器测试固定持久化、发布、token 投影和完整撤回行为。设置 Web 场景通过文件输入导入真实 ZIP，观察已应用属性与 token，从 IndexedDB 重新加载，并恢复项目皮肤。

## 考虑过的替代方案

**让上游 CDP injector 运行于 Harness renderer。** 不采用，因为其应用身份、renderer URL 与生命周期假设属于 Codex，而 Harness Web renderer 没有等价进程。

**vendor 上游 injector 与 runtime CSS。** 不采用，因为这会在 `ui-theme` 之外重复主题所有权，并在 `ui-layout` 之外重复 DOM 所有权。主题包格式与 Safe CSS 规则才是互操作点。

**接受任意主题 CSS。** 不采用，因为持久本地包可以拉取资源、逃出注册部件、遮蔽交互元素，或建立基于 CSS 的数据通道。适配器只接受刻意收窄的视觉词汇。

**把背景和 CSS 存入 Host settings。** 不采用，因为数 MiB 的 renderer 资源不是 user-settings 文档字段，远程浏览器也不应把本地外观文件隐式上传到 Host。

## 后果

- 一个 renderer 同时只选择一个 Dream Skin 包；导入会替换此前的本地包。
- 使用相同 Client 插件路径的 renderer 获得相同行为，每个浏览器 profile 分别保存自己的 IndexedDB 选择。
- 正式包 hash 会强制校验，但 publisher 签名与上游主题库信任界面仍暂缓。
- 上游未来扩充 Safe CSS 词汇时，本适配器可能先拒绝，直到显式加入并测试。
