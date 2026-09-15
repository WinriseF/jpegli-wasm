import { rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
rmSync(new URL("../dist/index.d.ts.map", import.meta.url), { force: true });
const result = spawnSync(process.execPath, ["node_modules/typescript/bin/tsc", "-p", "tsconfig.json"], { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
