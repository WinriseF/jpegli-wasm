import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const dockerConfig = mkdtempSync(join(tmpdir(), "jpegli-wasm-docker-"));

try {
  const result = spawnSync(
    "docker",
    ["build", "--target", "artifacts", "--output", "type=local,dest=.", "."],
    {
      cwd: new URL("../", import.meta.url),
      env: { ...process.env, DOCKER_CONFIG: dockerConfig },
      shell: false,
      stdio: "inherit",
    },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(dockerConfig, { recursive: true, force: true });
}
