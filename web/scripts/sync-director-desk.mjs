import { cp, rm, stat } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(webRoot, ".director-desk-src", "dist");
const target = resolve(webRoot, "public", "director-desk");

const sourceInfo = await stat(source).catch(() => null);
if (!sourceInfo?.isDirectory()) {
  throw new Error(`Director desk build output is missing: ${source}`);
}

await rm(target, { recursive: true, force: true });
await cp(source, target, {
  recursive: true,
  filter: (sourcePath) => !relative(source, sourcePath).split(/[\\/]/).includes("local-assets"),
});
console.log(`Synced director desk without local assets: ${source} -> ${target}`);
