import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listLanIPv4 } from "./lan-ip.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const certsDir = path.join(rootDir, ".certs");

function runMkcert(args, { stdio = "pipe" } = {}) {
  return spawnSync("mkcert", args, { encoding: "utf8", stdio });
}

const probe = runMkcert(["-CAROOT"]);
if (probe.error?.code === "ENOENT") {
  console.error("brew install mkcert nss && mkcert -install");
  process.exit(1);
}
if (probe.status !== 0) {
  process.stderr.write(probe.stderr || probe.stdout);
  process.exit(probe.status ?? 1);
}

const caroot = probe.stdout.trim();
const ips = listLanIPv4();
const picked = ips[0] ?? "127.0.0.1";
const hosts = ["localhost", "127.0.0.1", "::1", ...ips];

fs.mkdirSync(certsDir, { recursive: true });

const certFile = path.join(certsDir, "dev-cert.pem");
const keyFile = path.join(certsDir, "dev-key.pem");
const generated = runMkcert(["-cert-file", certFile, "-key-file", keyFile, ...hosts], {
  stdio: "inherit",
});
if (generated.status !== 0) {
  process.exit(generated.status ?? 1);
}

const rootCaPem = path.join(caroot, "rootCA.pem");
if (!fs.existsSync(rootCaPem)) {
  console.error(`mkcert rootCA.pem not found at ${rootCaPem}`);
  process.exit(1);
}
// iOS profile install expects a .cer name; keep PEM bytes (MIME is applied later).
fs.copyFileSync(rootCaPem, path.join(certsDir, "mkcert-rootCA.cer"));

fs.writeFileSync(
  path.join(certsDir, "lan.json"),
  `${JSON.stringify({ ips, picked }, null, 2)}\n`,
);

console.log(`SAN hosts: ${hosts.join(" ")}`);
console.log(`Wrote ${path.relative(rootDir, certsDir)}/ ({dev-cert,dev-key}.pem, mkcert-rootCA.cer, lan.json)`);
