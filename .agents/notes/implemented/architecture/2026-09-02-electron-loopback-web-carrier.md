# Agent Note: Electron uses the authenticated loopback Web carrier

Status: implemented

English | [中文](2026-09-02-electron-loopback-web-carrier.zh.md)

## Problem

The desktop application must track the official Web client without maintaining a second static client roster or a parallel RPC protocol. The packaged application also needs a complete Harness runtime, native subprocess helpers, authenticated Renderer communication, and deterministic process teardown without requiring Node or a repository checkout on the target Mac.

## Decision

Electron Main owns one self-contained Harness runtime process and launches its shipped `web` profile with `--port 0 --no-open`. It waits for the existing `dsh web:` readiness line, validates that the URL is authenticated HTTP on loopback, and only then creates the BrowserWindow. The Renderer uses the ordinary Web manifest, dynamic client plugin loader, HTTP RPC, and SSE stream. Electron does not carry a client roster, proxy API calls through IPC, or expose a preload bridge.

The macOS application embeds the existing macOS arm64 runtime executable beside its ripgrep and `node-pty` spawn-helper companions. Development launches the source CLI through the repository's Node process; both layouts select the same profile and arguments. Packaging builds the official client environment before creating the runtime, while `DSH_ELECTRON_RUNTIME_DIR` may reuse products from the same commit.

Main treats the emitted backend origin as the only internal navigation authority. The BrowserWindow enables sandboxing and context isolation, denies permission requests, rejects non-origin navigation, and opens external HTTP(S) destinations through the operating system. Application shutdown sends SIGTERM to the backend, waits five seconds, and then uses SIGKILL if the owned process remains alive.

## Alternatives considered

**A private stdio JSON-RPC carrier and static Renderer roster.** This duplicates transport and assembly responsibilities already owned by the Web profile. Every client package change would require a desktop roster update, and the desktop carrier would need separate streaming, cancellation, event, and authentication coverage.

**Run the Harness inside Electron Main.** Loading the product runtime into Main would mix application privileges with the Harness plugin graph and prevent reuse of the tested self-contained runtime distribution.

**Load an unauthenticated fixed localhost port.** A fixed port conflicts with concurrent runs, while an unauthenticated local service would let unrelated pages reach the Harness API. Port `0` and the Web profile's existing one-time token avoid both failures.

## Consequences

- Web client additions and removals reach the desktop application through the Host-generated manifest without Electron code changes.
- The desktop process boundary stays visible and testable: the e2e test boots the real Web profile, requires the official shell's New session control, and checks that Node remains unavailable in the Renderer. A mounted startup-error view does not satisfy readiness.
- Desktop-only Browser, Terminal, deep-link, update, and operating-system integration capabilities remain separate future plugins or Main-owned surfaces; the carrier does not invent placeholder APIs for them.
- The first macOS artifact is arm64-only, unsigned, and not notarized.
