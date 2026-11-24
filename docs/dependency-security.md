# Dependency security

Rechecked on 2026-11-24 for the local npm dependency tree. The production 0.4.3 dependency fixes are retained in the upcoming 0.5.0 release.

## Patched dependencies

Root overrides select `glob >=14.0.2` and `minimatch >=11.0.1` within their patched major versions. The lockfile resolves glob 14.0.3 and minimatch 11.0.3. These address:

- [Glob cancellation bypass](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)
- [Minimatch pattern amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249)

The affected path comes through Lens component packages → `@k8slens/test-utils` → `@async-fn/jest` → Jest/coverage tooling. This extension runs its own tests with Node's test runner; the compatibility regression additionally exercises Jest discovery, test execution with Babel coverage, coverage exclusion, glob matching and cancellation after a filesystem read starts because the overrides cross transitive major-version ranges.

TypeScript 7.0.2 is the development compiler so a clean installation supports the ES2025 settings in the Lens tooling's base configuration. The extension's ES2022 output target and host dependency ranges are unchanged.

## Withdrawn upstream advisory

[GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4) was withdrawn on 2026-11-16. At the time of the 0.4.3 release, npm reported five low-severity affected package entries for this one root advisory: deepmerge, jest-config, @jest/core, jest-cli and jest. The published 0.4.3 changelog retains that release-time status.

The lockfile still resolves deepmerge 4.3.1 through `jest-config`. The current npm audit reports zero vulnerabilities without suppression or a deepmerge downgrade. Restoration of the production dependency fixes on the feature branch is tracked in [issue #14](https://github.com/devnetge/lens-image-explorer/issues/14).

## Scope and validation

Use `npm ci`, `npm test`, `npm run prepublishOnly` and `npm audit` to reproduce validation. The historical audit from 0.4.2 reported 19 affected package entries: 16 moderate and three low. The original remediation reduced that to five low entries for the deepmerge advisory. Following its withdrawal, the 2026-11-24 lockfile audit reports zero vulnerabilities.

The original 0.4.3 validation passed 141 tests and the type, host-compatibility, build and publication checks. Its cancellation control against glob 13.0.6 started two more filesystem reads after abort; glob 14.0.3 started none with the same fixture. The restored regression exercises this mid-walk cancellation behavior along with real Jest test execution and coverage collection.

Current branch validation on 2026-11-24: a clean installation succeeded, all 156 tests passed, and type checks, Lens host dependency checks, the build and publication-readiness checks passed. The installed tree resolves glob 14.0.3, minimatch 11.0.3 and deepmerge 4.3.1; npm audit reports zero vulnerabilities. Runtime source and direct dependency ranges are unchanged by this restoration. These checks do not establish native Lens visual acceptance or publication of 0.5.0.

Lens supplies the extension's host libraries at runtime. These root overrides control this checkout's dependency installation; they do not patch the running Lens application, and npm does not inherit a dependency package's overrides into another application's root dependency tree. No claim is made that updating this extension alone patches the user's Lens runtime.
