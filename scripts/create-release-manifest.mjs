import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const version = process.env.RELEASE_VERSION;
const output = process.env.RELEASE_MANIFEST ?? "release/release-manifest.json";

if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("RELEASE_VERSION must be a semantic version without the leading v.");
  process.exit(1);
}

const parent = dirname(output);
if (parent !== ".") mkdirSync(parent, { recursive: true });
writeFileSync(
  output,
  `${JSON.stringify({
    version,
    generatedAt: new Date().toISOString(),
    artifacts: [
      `zhiying-backend-app-${version}.jar`,
      `zhiying-web-${version}-standalone.tar.gz`,
    ],
    build: {
      frontend: "npm run build --prefix web",
      backend: "mvn -B -ntp package -f backend/pom.xml",
    },
  }, null, 2)}\n`,
);
