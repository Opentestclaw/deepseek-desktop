# @deepseek-ai/dsh-desktop-app

English | [中文](README.zh.md)

Host bundle layered over `@deepseek-ai/dsh-base` by the shipped `desktop` profile. It composes the existing GUI business services, ApiProxy, Typert Connection runner, workspace and native-directory support, settings and credentials, session projections, goals, jobs, subagents, approvals and questions through agent presets, plus `@deepseek-ai/dsh-host-stdio-jsonrpc`.

The bundle deliberately disables HMR and omits Web Server, WebSocket, static assets, Host-generated Client manifests, and server-side Client bundles. UI code belongs to `apps/electron`; the child remains an ordinary Harness plugin tree.

Inspect the resolved composition with:

```sh
pnpm dsh --profile desktop --dump-config
```

The profile uses the normal Harness home, profile patches, settings document, credential references, persistence paths, and agent-preset composition. `session-query-sqlite` remains memory-backed and unopened unless a consumer needs it, matching the development-client scope.

## Model Experience

Indirectly, through the inserted rows and selected agent preset: their packages own every model-facing effect, while this patch-list carrier contributes none.

#### KV Cache effect

None beyond the selected preset's normal behavior.

## Known Limitations and Deferred Work

- This bundle is intended for the local Electron child process and does not authenticate remote callers.
- It has no Web or automation SDK entry point; those remain separate profiles and protocols.
- Packaging and application-update services are outside this Host composition.
