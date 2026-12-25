#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { spawnSync } from "node:child_process";

const envPath = `${process.cwd()}/.env`;
if (!existsSync(envPath)) {
  console.error("Missing .env. Run scripts/bootstrap-production.mjs and deploy first.");
  process.exit(1);
}
const rl = createInterface({ input: stdin, crlfDelay: Infinity });
const lines = rl[Symbol.asyncIterator]();
async function ask(label) {
  stdout.write(label);
  const next = await lines.next();
  if (next.done) throw new Error("Input ended before all required values were provided.");
  return String(next.value).trim();
}
try {
  const provider = (await ask("Chat provider (openai/gemini): ")).toLowerCase();
  if (!["openai", "gemini"].includes(provider)) throw new Error("Choose openai or gemini.");
  const apiKey = await ask(`${provider} API key: `);
  const model = await ask("Exact model ID enabled for this API key: ");
  const hasWhitespace = (value) => [...value].some((char) => char.charCodeAt(0) <= 32);
  if (!apiKey || hasWhitespace(apiKey) || !model || hasWhitespace(model)) throw new Error("API key and model ID are required; whitespace is not allowed.");
  let content = readFileSync(envPath, "utf8");
  const values = provider === "openai"
    ? { OPENAI_API_KEY: apiKey, OPENAI_MODEL: model, HOOSH_WORKER_ENABLED: "true" }
    : { GEMINI_API_KEY: apiKey, GEMINI_MODEL: model, HOOSH_WORKER_ENABLED: "true" };
  for (const [key, value] of Object.entries(values)) {
    const pattern = new RegExp(`^${key}=.*$`, "m");
    if (pattern.test(content)) content = content.replace(pattern, `${key}=${value}`);
    else throw new Error(`Missing ${key} in .env; restore it from .env.example first.`);
  }
  writeFileSync(envPath, content, { mode: 0o600 });
  chmodSync(envPath, 0o600);
  console.log(`Saved ${provider} chat configuration. The media worker remains disabled.`);
  const result = spawnSync("docker", ["compose", "--profile", "production", "up", "-d", "hoosh-worker"], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Could not start the chat worker; inspect Docker Compose logs.");
  console.log("Chat worker started. Check: docker compose logs -f hoosh-worker");
} finally {
  rl.close();
}
