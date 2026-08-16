# Agent Note: Codex-style GUI prototype and first Web client skin

Status: implemented

English | [中文](2026-08-16-codex-style-gui-prototype.zh.md)

## Problem

The repository has a Web GUI and a Host/Client RPC protocol, but desktop product work needs a concrete interaction artifact that can be reviewed independently of carrier implementation. Architecture notes explain why GUI surfaces consume the same Session, projection, approval, question, plan, tool, and review facts, yet they do not show how those facts coexist in a single desktop shell.

Codex's desktop surface makes the missing product question visible: a coding task is not just a chat transcript. It is a task list, a current turn, streamed assistant output, tool activity, human blocking points, file review, workspace state, and settings in one application. Without a prototype, implementation work can over-focus on transport plumbing and miss the surface-level state granularity that the carrier must preserve.

The prototype also needs to remain compatible with Codex Dream Skin's external skinning model. That project themes Codex through a local CDP injection, stable shell selectors, and Safe CSS constrained to registered `data-ds-part` widgets. A desktop GUI that wants the same skin ecosystem must expose equivalent shell anchors instead of inventing an unskinnable DOM.

## Decision

`apps/web/prototypes/codex-style-client.html` is the static product prototype for the desktop GUI, and the first production skin lives in the existing Web client packages. The prototype remains outside production runtime and adds no shipped route. The Web client skin changes the established slot owners instead of copying the prototype's local state.

The prototype demonstrates these product objects in one client:

- task list and task switching;
- current task header with mode, model, branch, and approval profile;
- conversation transcript with user messages, assistant streaming, tool cards, plan review, approvals, and questions;
- unframed main thread chrome with regular-weight typography, a single lightweight title row, plain assistant prose, subdued user bubbles, floating details, and a floating composer;
- composer mode controls for local, worktree, and cloud-style execution targets;
- right details panel for activity, files, review, and task settings;
- command palette for task-local actions;
- Codex-style settings view with the account popover, settings navigation, general permissions, appearance, voice, configuration, personalization, usage, plugins, browser, computer control, hooks, connections, Git, environment, and archived-chat pages;
- plugin Add menu and add-marketplace dialog states.

The live Web client and static prototype expose Codex Dream Skin-compatible anchors: `.app-shell-left-panel`, `[data-app-shell-main-surface]`, `header[data-app-shell-header-edge-scroll]`, a home route with `data-testid="home-icon"`, `.composer-surface-chrome`, `.thread-scroll-container`, stable message attributes, and Safe CSS `data-ds-part` names where applicable. The prototype also provides a local Dream Skin preview toggle that uses the same root attributes and CSS variables without bundling Dream Skin itself.

The first Web client skin is limited to `ui-layout`, `ui-sidebar`, `ui-workspace`, `ui-conversation`, and `client/web` base styles. It aligns typography, spacing, panel separators, chat bubbles, the composer, the task sidebar, and right details chrome with the Codex-style artifact while preserving the existing Client plugin tree, ApiProxy methods, Session projections, tool renderers, and approval/question/plan interactions.

The prototype intentionally stays static. Electron reuses the existing Client plugin tree, ApiProxy methods, Session projections, tool renderers, and approval/question/plan interactions. The prototype guides placement and interaction flow; it is not a parallel app framework, a second protocol, or a source of durable state.

## Alternatives considered

**Start directly with Electron code.** Rejected for this step because the open design question is product granularity rather than whether Electron can host a renderer. A static HTML artifact lets reviewers click through the intended surface before transport and packaging choices harden.

**Copy an OpenAI-branded interface pixel for pixel.** Rejected because the useful target is Codex's interaction model, not proprietary branding or assets. The prototype may use a restrained Codex-like layout and vocabulary while retaining DSH ownership and avoiding OpenAI logos or bundled proprietary material.

**Replace the existing React client with the prototype DOM.** Rejected because the production GUI already has slot contracts, package-owned renderers, and runtime state sources. The first Web pass maps the prototype's layout language onto those packages instead of importing the static artifact or its ad hoc state.

**Bundle Codex Dream Skin runtime assets into the prototype.** Rejected because compatibility should be expressed through DOM anchors, root state, and theme variables. Vendoring the external injector would make this repository track another product's runtime instead of defining a compatible shell surface.

## Verification

- The static HTML file opens directly from disk and exercises the major task, transcript, decision, details, command palette, theme, account-menu, settings-navigation, plugin-marketplace, and settings-page interactions without a backend.
- The Web client exposes the Codex-style shell anchors and uses the same regular-weight, light-framed main layout without adding a second route or client state store.
- Dream Skin's documented selector model can identify the prototype's shell main, left panel, header, home route, thread, messages, composer, composer toolbar, project selector, and dialogs.
- The prototype remains separate from `apps/web` production entry points and is not imported by `apps/web/src/main.ts` or the shipped Vite build.
- Electron maps real interactions to existing Client plugin packages and renders explicit unavailable states for prototype destinations without Harness providers.

## Consequences

The prototype can drift from production behavior because it is not an implementation artifact. Tests and package READMEs own real behavior; the static file remains a review and alignment tool while it guides product decisions. The regular-weight skin also relies on color and spacing contrast to preserve hierarchy.
