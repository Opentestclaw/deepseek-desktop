# host/ — GUI host half

English | [中文](README.zh.md)

The Host side of dsh GUIs: the shared API gateway, Web HTTP carrier, desktop stdio carrier, and Host-side native adapters. Client packages live in [`client/`](../client/README.md); [`apps/cli`](../../apps/cli/README.md) boots the selected profile for [`apps/web`](../../apps/web/) or [`apps/electron`](../../apps/electron/). All **product** packages.

| Package | Role | ctx key |
|---|---|---|
| [`apiproxy/`](apiproxy/README.md) | Shared host API gateway and wire contract | `ctx.apiProxy` |
| [`webserver/`](webserver/README.md) | HTTP route carrier | `ctx.webServer` |
| [`stdio-jsonrpc/`](stdio-jsonrpc/README.md) | Desktop ApiProxy and Connection carrier over process stdio | consumes `ctx.apiProxy`; installs local Connection dispatch |
| [`frontend-static/`](frontend-static/README.md) | SPA dist server on the webserver fallback seat | consumes `ctx.webServer` |
| [`directory-picker/`](directory-picker/README.md) | Workspace-directory picking seam | `ctx.directoryPicker` |
| [`directory-picker-native/`](directory-picker-native/README.md) | Native directory-picker backend and browser interaction | registers `ctx.directoryPicker` |
| [`directory-picker-browse/`](directory-picker-browse/README.md) | In-app directory-browser backend and interaction | registers `ctx.directoryPicker` |
| [`directory-picker-auto/`](directory-picker-auto/README.md) | Host-adaptive picker composition | mounts a backend |
| [`plugin-inventory/`](plugin-inventory/README.md) | Read-only projection of current Loader entries | Remote `pluginInventory/list` |

`apiproxy` remains transport-independent; [`client/connection`](../client/connection/README.md) selects the browser HTTP/WebSocket or Electron Preload carrier. Picker implementations replace one another behind the shared seam.

The subsystem references: [web-server.md](../../docs/subsystems/web-server.md) and [workspace.md](../../docs/subsystems/workspace.md) (the picker seam).
