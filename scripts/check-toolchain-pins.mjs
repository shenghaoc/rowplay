#!/usr/bin/env node
// Fails when the installed Vite / Vitest toolchain drifts from the exact
// versions that the installed `vite-plus` pins.
//
// `vite-plus` pins its Vite core (the `vite` alias to
// `@voidzero-dev/vite-plus-core`), `vitest` and `@vitest/browser-playwright`
// to exact versions. The catalog in `pnpm-workspace.yaml` lists them as
// separate entries, so a partial bump can leave them out of step. This script
// reads installed `package.json` files only, so it needs no YAML parser.
//
// Usage: node scripts/check-toolchain-pins.mjs [projectRoot]

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * @typedef {{
 *   name?: string,
 *   version?: string,
 *   dependencies?: Record<string, string>,
 *   peerDependencies?: Record<string, string>,
 * }} PackageJson
 */

/** Installed packages that must match a `vite-plus` pin. */
export const CHECKED_PACKAGES = /** @type {const} */ ([
  "vite",
  "vitest",
  "@vitest/browser-playwright",
  "@vitest/coverage-v8",
]);

export const FIX_HINT = "run `vp migrate && vp install` and commit";

/**
 * Splits a dependency spec into the package name and version it installs.
 * `npm:@scope/pkg@1.2.3` resolves to `@scope/pkg` at `1.2.3`; a plain spec
 * keeps the dependency's own name.
 *
 * @param {string} dependencyName
 * @param {string} spec
 * @returns {{ name: string, version: string }}
 */
export function parseSpec(dependencyName, spec) {
  if (spec.startsWith("npm:")) {
    const target = spec.slice("npm:".length);
    const at = target.lastIndexOf("@");
    if (at > 0) return { name: target.slice(0, at), version: target.slice(at + 1) };
    return { name: target, version: "" };
  }
  return { name: dependencyName, version: spec };
}

/**
 * Reads the expected name and version of each checked package from the
 * `vite-plus` manifest. `@vitest/coverage-v8` has no pin of its own in
 * `vite-plus`; it must match the `vitest` pin.
 *
 * @param {PackageJson} vitePlus
 * @returns {Record<(typeof CHECKED_PACKAGES)[number], { name: string, version: string | undefined }>}
 */
export function expectedPins(vitePlus) {
  const deps = vitePlus.dependencies ?? {};
  const peers = vitePlus.peerDependencies ?? {};
  const vite = deps.vite === undefined ? undefined : parseSpec("vite", deps.vite);
  return {
    vite: vite ?? { name: "vite", version: undefined },
    vitest: { name: "vitest", version: deps.vitest },
    "@vitest/browser-playwright": {
      name: "@vitest/browser-playwright",
      version: peers["@vitest/browser-playwright"],
    },
    "@vitest/coverage-v8": { name: "@vitest/coverage-v8", version: deps.vitest },
  };
}

/**
 * Compares the installed packages with the `vite-plus` pins.
 *
 * @param {PackageJson} vitePlus the installed `vite-plus/package.json`
 * @param {Partial<Record<string, PackageJson | undefined>>} installed
 *   installed `package.json` per checked package (missing = not installed)
 * @returns {string[]} one line per mismatched package; empty when in step
 */
export function findMismatches(vitePlus, installed) {
  const expected = expectedPins(vitePlus);
  const vitePlusVersion = vitePlus.version ?? "?";
  /** @type {string[]} */
  const lines = [];
  for (const key of CHECKED_PACKAGES) {
    const want = expected[key];
    if (want.version === undefined) {
      lines.push(`${key}: vite-plus ${vitePlusVersion} declares no pin for it`);
      continue;
    }
    const wantLabel = `${want.name}@${want.version}`;
    const pkg = installed[key];
    if (!pkg) {
      lines.push(`${key}: not installed, vite-plus ${vitePlusVersion} pins ${wantLabel}`);
      continue;
    }
    const gotLabel = `${pkg.name ?? "?"}@${pkg.version ?? "?"}`;
    if (pkg.name !== want.name || pkg.version !== want.version) {
      lines.push(`${key}: installed ${gotLabel}, vite-plus ${vitePlusVersion} pins ${wantLabel}`);
    }
  }
  return lines;
}

/**
 * @param {string} root
 * @param {string} name
 * @returns {PackageJson | undefined}
 */
function readInstalled(root, name) {
  try {
    return JSON.parse(readFileSync(join(root, "node_modules", name, "package.json"), "utf8"));
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * @param {string} [root]
 * @returns {number} process exit code
 */
export function main(root = process.cwd()) {
  const vitePlus = readInstalled(root, "vite-plus");
  if (!vitePlus) {
    console.error(`check-toolchain-pins: vite-plus is not installed; ${FIX_HINT}`);
    return 1;
  }
  /** @type {Record<string, PackageJson | undefined>} */
  const installed = {};
  for (const name of CHECKED_PACKAGES) installed[name] = readInstalled(root, name);
  const lines = findMismatches(vitePlus, installed);
  if (lines.length === 0) {
    console.log(`check-toolchain-pins: toolchain matches vite-plus ${vitePlus.version}`);
    return 0;
  }
  for (const line of lines) console.error(`check-toolchain-pins: ${line}`);
  console.error(`check-toolchain-pins: ${FIX_HINT}`);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(resolve(process.argv[2] ?? process.cwd()));
}
