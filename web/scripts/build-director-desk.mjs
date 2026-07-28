import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const npmExecPath = process.env.npm_execpath;
const result = spawnSync(npmExecPath ? process.execPath : "npm", npmExecPath ? [npmExecPath, "run", "build"] : ["run", "build"], {
  cwd: resolve(webRoot, ".director-desk-src"),
  env: { ...process.env, DIRECTOR_DESK_INCLUDE_LOCAL_ASSETS: "0" },
  stdio: "inherit",
});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
