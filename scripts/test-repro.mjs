import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
mkdirSync(join(root, ".cache"), { recursive: true });
const directory = mkdtempSync(join(root, ".cache/repro-"));
const config = join(directory, "docker-config");
mkdirSync(config);
for (const name of ["first", "second"]) {
  console.log(`Independent no-cache Docker build: ${name}`);
  await new Promise((resolve, reject) => {
    const child = spawn("docker", ["build", "--no-cache", "--target", "artifacts", "--output", `type=local,dest=${join(directory, name)}`, "."], {
      cwd: root, env: { ...process.env, DOCKER_CONFIG: config }, stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", code => code === 0 ? resolve() : reject(new Error(`Docker exited ${code}`)));
  });
}
for (const file of ["dist/jpegli.wasm", "dist/jpegli.js"]) {
  const hash = path => createHash("sha256").update(readFileSync(path)).digest("hex");
  const first = hash(join(directory, "first", file));
  assert.equal(hash(join(directory, "second", file)), first, `Non-reproducible ${file}`);
  assert.equal(hash(join(root, file)), first, `Working artifact differs: ${file}`);
  console.log(`PASS reproducible ${file}: ${first}`);
}
