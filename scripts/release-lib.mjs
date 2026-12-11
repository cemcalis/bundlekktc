// Shared helpers for scripts/release-*.mjs (no dependencies).
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const mobile = path.join(root, "apps/mobile");

export function parseArgs(argv, spec = {}) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") continue;
    if (!a.startsWith("--")) {
      out._.push(a);
      continue;
    }
    const k = a.slice(2);
    if (spec[k] === "bool") out[k] = true;
    else out[k] = argv[++i];
  }
  return out;
}

export function log(msg) {
  console.log(`\n==> ${msg}`);
}

export function die(msg, code = 1) {
  console.error(`\nERROR: ${msg}`);
  process.exit(code);
}

export function run(cmd, args, opts = {}) {
  console.log(`$ ${[cmd, ...args].join(" ")}`);
  const r = spawnSync(cmd, args, {
    stdio: "inherit",
    cwd: root,
    ...opts,
    env: { ...process.env, ...(opts.env ?? {}) },
  });
  if (r.status !== 0 && !opts.allowFail) die(`${cmd} ${args[0] ?? ""} exited with ${r.status ?? r.signal}`);
  return r.status === 0;
}

export function capture(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    encoding: "utf8",
    cwd: root,
    ...opts,
    env: { ...process.env, ...(opts.env ?? {}) },
  });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}

export const has = (bin) => capture("sh", ["-c", `command -v ${bin}`]).ok;

export function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** Mirrors scripts/env.sh: Java 17 + Android SDK, without touching the shell profile. */
export function androidEnv() {
  const home = os.homedir();
  const JAVA_HOME = process.env.JAVA_HOME ?? "/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home";
  const ANDROID_HOME = process.env.ANDROID_HOME ?? path.join(home, "Library/Android/sdk");
  const PATH = [
    path.join(JAVA_HOME, "bin"),
    path.join(ANDROID_HOME, "platform-tools"),
    path.join(ANDROID_HOME, "emulator"),
    path.join(ANDROID_HOME, "cmdline-tools/latest/bin"),
    process.env.PATH,
  ].join(path.delimiter);
  return { JAVA_HOME, ANDROID_HOME, ANDROID_SDK_ROOT: ANDROID_HOME, PATH };
}

export function latestBuildTool(androidHome) {
  const dir = path.join(androidHome, "build-tools");
  if (!fs.existsSync(dir)) return null;
  const v = fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return v.length ? path.join(dir, v[v.length - 1]) : null;
}

export function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}
