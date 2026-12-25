#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const root = process.cwd();
const envPath = `${root}/.env`;
const force = process.argv.includes("--force");
if (existsSync(envPath) && !force) {
  console.error(".env already exists. Refusing to overwrite it. Use --force only if you intend to replace all existing secrets.");
  process.exit(1);
}
const template = readFileSync(`${root}/.env.example`, "utf8");
const rl = createInterface({ input: stdin, crlfDelay: Infinity });
const inputLines = rl[Symbol.asyncIterator]();
async function ask(label) {
  stdout.write(label);
  const next = await inputLines.next();
  if (next.done) throw new Error("Input ended before all required values were provided.");
  return String(next.value).trim();
}
try {
  const domainInput = (await ask("Public domain (without https://): ")).toLowerCase();
  let domain = domainInput;
  if (domain.startsWith("https://")) domain = domain.slice(8);
  else if (domain.startsWith("http://")) domain = domain.slice(7);
  if (domain.endsWith("/")) domain = domain.slice(0, -1);
  if (!domain || /[^a-z0-9.-]/.test(domain) || !domain.includes(".")) throw new Error("A valid public domain is required.");
  const acmeEmail = await ask("Email for HTTPS certificate notices: ");
  const emailDomain = acmeEmail.split("@")[1];
  if (!acmeEmail.includes("@") || !emailDomain || !emailDomain.includes(".") || acmeEmail.includes(" ")) throw new Error("A valid certificate contact email is required.");
  const clientId = await ask("Google OAuth Client ID: ");
  const clientSecret = await ask("Google OAuth Client Secret: ");
  if (!clientId || !clientSecret) throw new Error("Google OAuth Client ID and Client Secret are required.");
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const privateB64 = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
  const publicB64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");
  const replacements = {
    POSTGRES_PASSWORD: randomBytes(36).toString("base64url"),
    ANHOOSH_DOMAIN: domain,
    ACME_EMAIL: acmeEmail,
    CORS_ORIGIN: `https://${domain}`,
    IDENTITY_PRIVATE_KEY_B64: privateB64,
    IDENTITY_PUBLIC_KEY_B64: publicB64,
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: clientSecret,
    GOOGLE_REDIRECT_URI: `https://${domain}/api/auth/google/callback`,
    FRONTEND_ORIGIN: `https://${domain}`,
    OAUTH_STATE_SECRET: randomBytes(48).toString("base64url"),
    OAUTH_COOKIE_SECURE: "true",
    HOOSH_INTERNAL_TOKEN: randomBytes(48).toString("base64url"),
    HOOSH_WORKER_ENABLED: "false",
    HOOSH_MEDIA_WORKER_ENABLED: "false",
  };
  let output = template;
  for (const [key, value] of Object.entries(replacements)) {
    const pattern = new RegExp(`^${key}=.*$`, "m");
    if (!pattern.test(output)) throw new Error(`Missing ${key} in .env.example`);
    output = output.replace(pattern, `${key}=${value}`);
  }
  writeFileSync(envPath, output, { mode: 0o600, flag: force ? "w" : "wx" });
  chmodSync(envPath, 0o600);
  console.log(".env created with mode 600.");
  console.log(`Google authorized redirect URI: https://${domain}/api/auth/google/callback`);
  console.log("Keep .env private. Never paste it into chat or commit it to Git.");
  console.log("AI workers remain disabled until provider credentials and model policies are verified.");
} finally {
  rl.close();
}
