import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = process.cwd();
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const temp = resolve(".local-tmp");
mkdirSync(temp, { recursive: true });
const work = mkdtempSync(join(temp, "package-"));
function run(command, args, cwd = work) {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, TMPDIR: work, NODE_PATH: "" },
  }).trim();
}

const patterns = {
  "private path": /(?:\/(?:home|workspace|Users|root)\/|[a-z]:[\\/]+Users[\\/]|file:\/\/)/i,
  "private key": /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  "embedded credential":
    /(?:api[_-]?(?:key|secret)|password|passphrase|access[_-]?token|_authToken|secret)["']?\s*[:=]\s*["']?[^\s"']{6,}/i,
  "access token": /\b(?:gh[pousr]_|github_pat_|npm_|sk-|AKIA|xox[baprs]-)[\w-]{16,}/,
  "URL credential": /https?:\/\/[^\s/]+:[^\s/]+@/i,
};

try {
  const [pack] = JSON.parse(
    run("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", work], root),
  );
  assert.equal(pack.name, pkg.name);
  assert.equal(pack.version, "0.1.0");
  const archive = join(work, pack.filename);
  const files = run("tar", ["-tzf", archive]).split("\n");
  for (const file of files) {
    assert.match(
      file,
      /^package\/(?:package\.json|README\.md|LICENSE|dist\/[\w-]+(?:\.js|\.d\.ts))$/,
    );
    const contents = run("tar", ["-xOzf", archive, file]);
    for (const [label, pattern] of Object.entries(patterns)) {
      if (pattern.test(contents)) throw new Error(`Potential ${label} in ${file}`);
    }
  }
  for (const file of ["README.md", "LICENSE", "dist/cli.js", "dist/index.js", "dist/index.d.ts"]) {
    assert.ok(files.includes(`package/${file}`), `Missing ${file}`);
  }
  console.log(`PASS ${pack.filename} (${files.length} files scanned)`);

  writeFileSync(join(work, "package.json"), JSON.stringify({ private: true, type: "module" }));
  run("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", archive]);
  const cli = join(work, "node_modules", ".bin", "connors-rsi");
  assert.equal(run(cli, ["--version"]), pkg.version);
  assert.match(run(cli, ["--help"]), /Usage: connors-rsi/);
  const smoke = `
    import assert from "node:assert/strict";
    import {connorsRsi, scan, venues} from "${pkg.name}";
    for (const name of ${JSON.stringify([pkg.name, ...Object.keys(pkg.dependencies)])}) {
      assert.ok(import.meta.resolve(name).startsWith(new URL("./node_modules/",import.meta.url).href),name);
    }
    assert.equal(venues.length,10);
    assert.equal(typeof scan,"function");
    assert.equal(connorsRsi(Array(102).fill(10)).value,100/3);
  `;
  writeFileSync(join(work, "smoke.mjs"), smoke);
  run(process.execPath, ["smoke.mjs"]);
  console.log("PASS isolated install, CLI, ESM exports and SDK resolution");
} finally {
  rmSync(work, { recursive: true, force: true });
}
