import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, writeFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { readdir } from "node:fs";

const require = createRequire(join(process.cwd(), "package.json"));

test("patched glob/minimatch retain coverage filtering, cancellation and Jest execution", async t => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "lens-dependency-compatibility-")));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, "src"));
  await writeFile(join(directory, "src", "app.js"), "module.exports = 1;\n");
  await writeFile(join(directory, "src", "app.test.js"), "test('fixture', () => expect(require('./app')).toBe(1));\n");
  const coverageRequire = createRequire(require.resolve("test-exclude"));
  const { glob } = coverageRequire("glob");
  const { minimatch } = coverageRequire("minimatch");
  assert.deepEqual(await glob("src/**/*.js", { cwd: directory, ignore: "**/*.test.js" }), ["src/app.js"]);
  assert.equal(minimatch("src/app.js", "src/**/*.js"), true);
  assert.equal(minimatch("src/app.test.js", "**/*.test.js"), true);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(glob("**/*", { cwd: directory, signal: controller.signal }), { name: "AbortError" });
  const midWalkAbort = new AbortController();
  let readsAfterAbort = 0;
  await assert.rejects(glob("**/*", { cwd: directory, signal: midWalkAbort.signal, fs: {
    readdir: (path: any, options: any, callback: any) => {
      if (midWalkAbort.signal.aborted) readsAfterAbort++;
      readdir(path, options, (error, entries) => {
        midWalkAbort.abort();
        callback(error, entries);
      });
    },
  } }), { name: "AbortError" });
  // Drain callbacks already queued by the walker; aborted reads must not fan out.
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(readsAfterAbort, 0);
  const TestExclude = require("test-exclude");
  const coverage = new TestExclude({ cwd: directory, include: ["src/**/*.js"], exclude: ["**/*.test.js"], extension: [".js"] });
  assert.deepEqual(coverage.globSync(), ["src/app.js"]);
  const jestEntry = require.resolve("jest/bin/jest");
  const result = execFileSync(process.execPath, [jestEntry, "--listTests", "--runInBand", "--json", "--config", JSON.stringify({ rootDir: directory, testMatch: ["**/*.test.js"] })], { cwd: directory, encoding: "utf8" });
  assert.deepEqual(JSON.parse(result), [await realpath(join(directory, "src", "app.test.js"))]);
  const executed = execFileSync(process.execPath, [jestEntry, "--runInBand", "--json", "--coverage", "--coverageReporters=json", "--config", JSON.stringify({
    rootDir: directory, testMatch: ["**/*.test.js"], collectCoverageFrom: ["src/**/*.js"], coverageDirectory: join(directory, "coverage"),
  })], { cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const report = JSON.parse(executed);
  assert.equal(report.success, true);
  assert.equal(report.numPassedTests, 1);
  assert.deepEqual(Object.keys(report.coverageMap), [await realpath(join(directory, "src", "app.js"))]);
});
