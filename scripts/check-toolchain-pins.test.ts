import { describe, expect, it } from "vite-plus/test";
import { FIX_HINT, expectedPins, findMismatches, parseSpec } from "./check-toolchain-pins.mjs";

const vitePlus = {
  name: "vite-plus",
  version: "1.9.0",
  dependencies: {
    vite: "npm:@voidzero-dev/vite-plus-core@8.4.0",
    vitest: "5.1.2",
  },
  peerDependencies: {
    playwright: "*",
    "@vitest/browser-playwright": "5.1.2",
  },
};

const matching = {
  vite: { name: "@voidzero-dev/vite-plus-core", version: "8.4.0" },
  vitest: { name: "vitest", version: "5.1.2" },
  "@vitest/browser-playwright": { name: "@vitest/browser-playwright", version: "5.1.2" },
  "@vitest/coverage-v8": { name: "@vitest/coverage-v8", version: "5.1.2" },
};

describe("parseSpec", () => {
  it("resolves an npm: alias to the target package", () => {
    expect(parseSpec("vite", "npm:@voidzero-dev/vite-plus-core@8.4.0")).toEqual({
      name: "@voidzero-dev/vite-plus-core",
      version: "8.4.0",
    });
  });

  it("keeps the dependency name for a plain version", () => {
    expect(parseSpec("vitest", "5.1.2")).toEqual({ name: "vitest", version: "5.1.2" });
  });
});

describe("expectedPins", () => {
  it("ties @vitest/coverage-v8 to the vitest pin", () => {
    expect(expectedPins(vitePlus)["@vitest/coverage-v8"].version).toBe("5.1.2");
  });
});

describe("findMismatches", () => {
  it("returns nothing when every package matches its pin", () => {
    expect(findMismatches(vitePlus, matching)).toEqual([]);
  });

  it("reports one line per drifted package", () => {
    const lines = findMismatches(vitePlus, {
      ...matching,
      vitest: { name: "vitest", version: "5.0.3" },
      "@vitest/coverage-v8": { name: "@vitest/coverage-v8", version: "5.0.3" },
    });
    expect(lines).toEqual([
      "vitest: installed vitest@5.0.3, vite-plus 1.9.0 pins vitest@5.1.2",
      "@vitest/coverage-v8: installed @vitest/coverage-v8@5.0.3, vite-plus 1.9.0 pins @vitest/coverage-v8@5.1.2",
    ]);
  });

  it("flags a vite alias that resolves to the wrong package", () => {
    const lines = findMismatches(vitePlus, {
      ...matching,
      vite: { name: "vite", version: "8.4.0" },
    });
    expect(lines).toEqual([
      "vite: installed vite@8.4.0, vite-plus 1.9.0 pins @voidzero-dev/vite-plus-core@8.4.0",
    ]);
  });

  it("flags a vite core left behind by a vite-plus bump", () => {
    const lines = findMismatches(vitePlus, {
      ...matching,
      vite: { name: "@voidzero-dev/vite-plus-core", version: "1.1.0" },
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("pins @voidzero-dev/vite-plus-core@8.4.0");
  });

  it("reports a missing package", () => {
    const { "@vitest/browser-playwright": _omit, ...rest } = matching;
    expect(findMismatches(vitePlus, rest)).toEqual([
      "@vitest/browser-playwright: not installed, vite-plus 1.9.0 pins @vitest/browser-playwright@5.1.2",
    ]);
  });

  it("reports a pin that vite-plus does not declare", () => {
    const lines = findMismatches({ ...vitePlus, peerDependencies: {} }, matching);
    expect(lines).toEqual(["@vitest/browser-playwright: vite-plus 1.9.0 declares no pin for it"]);
  });

  it("names the fix in its hint", () => {
    expect(FIX_HINT).toBe("run `vp migrate && vp install` and commit");
  });
});
