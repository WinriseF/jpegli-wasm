import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, mkdtempSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { createServer } from "node:net";
import { chromium } from "playwright-core";
import { chromeExecutable } from "../test/chrome.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
mkdirSync(join(root, ".cache"), { recursive: true });
const fixture = mkdtempSync(join(root, ".cache", "consumer-"));
cpSync(join(root, "test/fixtures/consumer"), fixture, { recursive: true });
const npm = process.env.npm_execpath;
if (!npm) throw new Error("Run using npm run test:package");
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };

function run(args, cwd = root) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", code => code === 0 ? resolve() : reject(new Error(`${args.join(" ")} exited ${code}`)));
  });
}
await run([npm, "pack", "--ignore-scripts", "--pack-destination", fixture]);
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const tarball = join(fixture, `winrisef-jpegli-wasm-${manifest.version}.tgz`);
// No ignore-scripts here: prove normal consumer installation needs no toolchain.
await run([npm, "install", "--no-audit", "--no-fund", tarball], fixture);
await run([join(root, "node_modules/typescript/bin/tsc"), "-p", fixture]);
const browser = await chromium.launch({ executablePath: chromeExecutable(), headless: true });
async function checkServer(args) {
  const allocator = createServer();
  await new Promise(resolve => allocator.listen(0, "127.0.0.1", resolve));
  const port = allocator.address().port;
  await new Promise(resolve => allocator.close(resolve));
  const child = spawn(process.execPath, [...args, "--port", String(port)], { cwd: fixture, env, stdio: "inherit" });
  let failure;
  child.on("error", error => { failure = error; });
  const url = `http://127.0.0.1:${port}`;
  const page = await browser.newPage();
  try {
    const deadline = Date.now() + 120000;
    for (;;) {
      if (failure || child.exitCode !== null) throw failure ?? new Error("Server exited");
      try { if ((await fetch(url)).ok) break; } catch { /* startup */ }
      if (Date.now() > deadline) throw new Error(`Server timeout: ${url}`);
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    page.on("pageerror", error => console.error(error));
    await page.goto(url);
    await page.waitForFunction(() => {
      const result = document.querySelector("#result");
      return result && result.textContent !== "pending";
    }, undefined, { timeout: 60000 });
    assert.equal(await page.locator("#result").textContent(), "PASS: browser + worker + Blob");
    console.log(`PASS ${args.join(" ")}: browser + worker + Blob`);
  } finally {
    await page.close();
    child.kill();
    if (child.exitCode === null) await new Promise(resolve => child.once("exit", resolve));
  }
}
try {
  const vite = join(root, "node_modules/vite/bin/vite.js");
  const next = join(root, "node_modules/next/dist/bin/next");
  await checkServer([vite, "--host", "127.0.0.1"]);
  await run([vite, "build", "--outDir", "vite-dist"], fixture);
  await checkServer([vite, "preview", "--outDir", "vite-dist", "--host", "127.0.0.1"]);
  await checkServer([next, "dev", "--hostname", "127.0.0.1"]);
  await run([next, "build"], fixture);
  await checkServer([next, "start", "--hostname", "127.0.0.1"]);
  console.log(`Package consumer checks passed. Artifacts: ${fixture}`);
} finally {
  await browser.close();
}
