# DeepSeek Harness

English | [中文](README.zh.md)

DeepSeek Harness (`dsh`) is an open-source agent harness developed by [DeepSeek AI](https://deepseek.com).

It is built on an **everything-is-a-plugin** architecture and powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512).

Documentation: [https://deepseek-harness.github.io/deepseek-harness/](https://deepseek-harness.github.io/deepseek-harness/)

## Developer preview

DeepSeek Harness is in _developer preview_ and iterating rapidly. **THERE WILL BE COMPATIBILITY-BREAKING CHANGES.**

Review the [safety notice](SAFETY.md) before running the project.

## Dream Skin themes

This repository extends the official DeepSeek Harness Web UI with native compatibility for [Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin) packages. Open **Settings → General → Appearance**, choose **Import Dream Skin**, and select a ZIP package. The importer accepts both schema-version-1 simplified packages and official manifest packages; **Restore project skin** removes the imported package. The selection is stored only in the current browser profile and does not change the built-in light, dark, or system preference.

Imported archives are size-bounded and revalidated at startup. The adapter verifies package structure, text and image payloads, official manifest sizes and hashes, and a deliberately narrow Safe CSS vocabulary; it does not verify publisher signatures. See the [theme package reference](packages/client/ui-theme/README.md) for the exact behavior and current limitations.

## Run

### Run from `npm`

Install `Node.js`, then run:

```sh
npx @deepseek-ai/dsh web
```

The command starts the Web UI at `http://127.0.0.1:3080` by default and opens it in the default browser for a local launch. An SSH launch only prints the host URL because the SSH client or editor owns the local forwarded address. Pass `--no-open` to run the server without opening a browser. See [Web UI guide](docs/user/guide/index.md).

### Run from source

To run from a repository checkout:

```sh
git clone https://github.com/Opentestclaw/deepseek-desktop.git
cd deepseek-desktop
pnpm install
pnpm run build
pnpm dsh web
```

`pnpm run build` prepares the repository artifacts. `pnpm dsh web` uses those built artifacts without rebuilding.

### Release package

[GitHub Releases](https://github.com/Opentestclaw/deepseek-desktop/releases) provide the complete, project-verified npm tarball set and its SHA-256 checksums for local or offline package workflows. This official-sync release line runs the Harness Web UI; it does not contain the Electron DMG or Windows installer from the repository's earlier desktop prototype.

## Community and support

- Submit feedback or bug reports through [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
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
