import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/release-notes.mjs", import.meta.url));
const notes = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

function changelog(t, content) {
  const directory = mkdtempSync(join(tmpdir(), "trama-release-notes-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "CHANGELOG.md");
  writeFileSync(file, content);
  return file;
}

test("prints only the body of a version in the middle of the changelog", () => {
  const result = notes("0.1.2");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    "### Patch Changes\n\n- 8794b45: The README links to the interactive guide published on GitHub Pages.\n",
  );
});

test("prints the last version through the end of the changelog", () => {
  const result = notes("0.1.0");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^### Minor Changes\n\n- b7b2283: First public release\./u);
  assert.ok(result.stdout.endsWith("a loader that shares the query cache.\n"));
});

test("reports a missing version", () => {
  const result = notes("9.9.9");
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /release notes.*9\.9\.9/iu);
});

test("matches the whole version heading", (t) => {
  const file = changelog(t, "## 0.1.10\n\nDifferent version.\n\n## 0.1.1\n\nExact version.\n");
  const result = notes("0.1.1", file);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "Exact version.\n");
});

test("reports an empty version section", (t) => {
  const file = changelog(t, "## 0.1.2\n\n  \n## 0.1.1\n\nEarlier notes.\n");
  const result = notes("0.1.2", file);
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /release notes.*0\.1\.2/iu);
});
