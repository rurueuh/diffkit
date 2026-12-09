import path from "node:path";
import { pathToFileURL } from "node:url";

const SUPPORTED_BINDINGS = new Set(["db", "kv", "storage"]);

const file = process.argv[2];
const { default: config } = await import(
  pathToFileURL(path.resolve(file)).href
);
const bindings = config.inference?.bindings ?? {};

for (const [kind, name] of Object.entries(bindings)) {
  if (name && !SUPPORTED_BINDINGS.has(kind)) {
    throw new Error(
      `${file} binds ${kind} (${name}), which docker/server.mjs does not provide yet`
    );
  }
}

const worker = {
  compatibilityDate: config.worker?.compatibility_date,
  compatibilityFlags: config.worker?.compatibility_flags ?? [],
  d1: bindings.db,
  kv: bindings.kv,
  r2: bindings.storage,
  versionMetadata: config.cloudflare?.version_metadata?.binding,
};

const missing = Object.keys(worker).filter((key) => !worker[key]);
if (missing.length > 0) {
  throw new Error(`Could not read ${missing.join(", ")} from ${file}`);
}

console.log(JSON.stringify(worker, null, 2));
