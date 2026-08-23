# Agent Note: Native Codex Dream Skin theme packages

Status: implemented

English | [中文](2026-08-21-native-dream-skin-theme-packages.zh.md)

## Problem

Stable `data-ds-part` names alone do not let a DeepSeek Harness user select a Codex Dream Skin package. The upstream launcher and CDP injector target the signed Codex application and its renderer lifecycle; adopting that process would bypass the Client plugin tree and would not support an ordinary Harness Web renderer.

A theme ZIP crosses file, archive, durable-storage, CSS, and image trust boundaries. Loading arbitrary CSS or trusting a previously imported IndexedDB record could let persistent input escape the intended presentation elements.

## Decision

`ui-theme` implements the public Dream Skin schema-version-1 package format as a native Client feature. The Appearance row imports one ZIP or restores the project skin. It accepts the simplified three-file package and the official manifest package at the ZIP root or inside one top-level directory, bounds compressed and expanded input, requires a flat registered payload after removing that optional wrapper, validates UTF-8 and JSON, checks the image signature, verifies official manifest byte counts and SHA-256 values, and compiles only registered Safe CSS selectors, states, properties, variables, and non-resource values. The adapter ignores `manifest.sig`; it verifies payload integrity but does not claim publisher identity.

The original validated ZIP is stored in renderer-local IndexedDB. Startup parses it again before publishing a Dream Skin snapshot, so durable bytes never become trusted presentation state. Built-in `light`/`dark`/`system` remains the Host-backed color-scheme preference; Dream Skin is an independent renderer-local presentation layer and importing it does not rewrite that preference.

`ui-layout` remains the only DOM writer. `ThemePresenter` derives the requested light or dark base, installs presenter-owned root and body attributes, image and color variables, and one Safe CSS style node, then retracts all of them on restore or disposal. The inert `dream-skin.css` bridge makes shell elements translucent only while a validated package is active. Production components expose the registered `app-shell`, `sidebar`, `main`, `header`, `home`, `home-hero`, `project-list`, `thread`, `message`, `composer`, `composer-toolbar`, and `dialog` parts; `root` maps to the document element.

## Verification

Parser tests cover simplified packages, one-directory wrapping, official manifest integrity, and rejected selectors, values, and extra files. Runtime and presenter tests pin persistence, publication, token projection, and complete retraction. The settings Web scenario imports a real ZIP through the file input, observes applied attributes and tokens, reloads from IndexedDB, and restores the project skin.

## Alternatives considered

**Run the upstream CDP injector against a Harness renderer.** Rejected because its application identity, renderer URL, and lifecycle assumptions belong to Codex, while a Harness Web renderer has no equivalent process.

**Vendor the upstream injector and runtime CSS.** Rejected because it would duplicate theme ownership outside `ui-theme` and DOM ownership outside `ui-layout`. The package format and Safe CSS rules are the interoperability point.

**Accept arbitrary theme CSS.** Rejected because a persistent local package could fetch resources, escape registered parts, obscure interaction elements, or create a CSS-based data channel. The adapter accepts a deliberately small visual vocabulary.

**Store the background and CSS in Host settings.** Rejected because multi-megabyte renderer assets are not user-settings document fields and remote browsers must not upload local appearance files to the Host implicitly.

## Consequences

- One renderer selects one Dream Skin package at a time; importing replaces the previous local package.
- Renderers using the same Client plugin path receive the same behavior, while each browser profile keeps its own IndexedDB selection.
- Official package hashes are enforced, but publisher signatures and the upstream theme-library trust interface remain deferred.
- The Safe CSS compiler may reject future upstream vocabulary until this adapter deliberately adds and tests it.
