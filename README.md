# DeepSeek Harness

English | [中文](README.zh.md)

DeepSeek Harness (`dsh`) is an open-source agent harness developed by [DeepSeek AI](https://deepseek.com).

It uses an architecture where **everything is a plugin**, and is powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://github.com/cordiverse/paper).

## Developer preview

DeepSeek Harness is currently in _developer preview_ and is iterating rapidly. **THERE WILL BE COMPATIBILITY-BREAKING CHANGES.**

## Desktop client

DeepSeek Desktop is the local Electron client for Harness. Its Codex-style interface runs in a sandboxed Renderer, while Electron Main supervises the existing `dsh --profile desktop` backend over line-delimited stdio JSON-RPC. The UI and Harness core remain independently maintainable, and Web keeps its HTTP/WebSocket transport.

[Download the unsigned preview builds](https://github.com/Opentestclaw/deepseek-desktop/releases) for macOS Apple Silicon or Windows x64, or run the client from source with the commands below.

### Workspace

![DeepSeek Desktop workspace with the new-session composer and workspace sidebar](assets/deepseek-desktop-overview.png)

A fresh local profile starts with an empty workspace view; sessions and project folders appear only after the user creates or selects them.

### Settings

![DeepSeek Desktop settings for agent preset, permissions, language, and appearance](assets/deepseek-desktop-settings.png)

The settings center exposes the assembled Harness plugins instead of maintaining a separate desktop configuration model.

## Features

- **Workspaces and sessions:** create, switch, search, rename, fork, and archive tasks across local project folders.
- **Agent interaction:** follow streamed messages and reasoning, inspect tool cards and plans, answer approvals or structured questions, queue prompts, and cancel active work.
- **Project context:** choose directories through the native picker and work with files, deliverables, goals, jobs, and subagents from the same session.
- **Models and control:** configure model providers, agent presets, permissions, credentials, themes, language, and the active plugin inventory.
- **Durable local state:** restore session history, reconnect and resynchronize after transport loss, and recover from a supervised backend restart.
- **Restricted desktop bridge:** Renderer code receives only typed, allowlisted Preload operations; it has no direct Node.js, filesystem, or process access.

Prototype destinations whose Harness providers are not installed stay visible with an explicit unavailable reason and never display simulated account, cloud, billing, device, marketplace, review, browser-control, or update data. See the [Electron client guide](apps/electron/README.md) for architecture, development, packaging, security, and current limitations.

## Run

### Run from `npm`

Install `Node.js`, then run:

```sh
npx @deepseek-ai/dsh web
```

The command starts the Web UI, served at `http://127.0.0.1:3080` by default. See [Web UI guide](docs/user/guide/index.md).

### Run from source

To run from a repository checkout:

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run build
pnpm dsh web
```

## Community and support

- Feel free to submit feedback or bug reports through [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- Add the [`dsh-plugin`](https://github.com/topics/dsh-plugin) topic to your plugin repository for discoverability.
- Join <a href="https://discord.gg/Ycq5dCaS4">DeepSeek Harness Discord community</a>.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

For agents, follow [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE)

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
