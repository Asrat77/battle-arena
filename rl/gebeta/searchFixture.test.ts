// The C search port (rl/gebeta/search_test.c) is checked against fixtures/search.txt.
// This test keeps that file honest: if the TypeScript bot changes, regenerate it
// (npx tsx rl/gebeta/genSearchFixture.ts), then the C test shows what must change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFixture } from "./genSearchFixture";

test("rl/gebeta/fixtures/search.txt matches the TypeScript alpha-beta bot", () => {
  const onDisk = readFileSync(new URL("./fixtures/search.txt", import.meta.url), "utf8");
  assert.equal(buildFixture(), onDisk);
});
