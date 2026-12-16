import { spawnSync } from "node:child_process";
const { CODESPACE_NAME, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN } =
  process.env;
if (!CODESPACE_NAME || !GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN)
  throw Error("Use npm run dev locally");
const origin =
  "https://" +
  CODESPACE_NAME +
  "-8787." +
  GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
const result = spawnSync(
  "npx",
  [
    "wrangler",
    "dev",
    "--local",
    "--port",
    "8787",
    "--var",
    "CODESPACE_ORIGIN:" + origin,
  ],
  { stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
