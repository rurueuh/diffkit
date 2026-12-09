import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Log, LogLevel, Miniflare } from "miniflare";

const APP_DIR = process.env.APP_DIR ?? "/app";
const DATA_DIR = process.env.DATA_DIR ?? "/data";
const PORT = Number(process.env.PORT ?? 3000);
const CRON = "*/5 * * * *";
const MODULE_FILE = /\.m?js$/;

const REQUIRED_ENV = [
  "GITHUB_OAUTH_CLIENT_ID",
  "GITHUB_OAUTH_CLIENT_SECRET",
  "GITHUB_APP_ID",
  "GITHUB_APP_SLUG",
  "GITHUB_APP_CLIENT_ID",
  "GITHUB_APP_CLIENT_SECRET",
  "GITHUB_APP_PRIVATE_KEY",
  "GITHUB_WEBHOOK_SECRET",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
];

const missing = REQUIRED_ENV.filter((name) => !process.env[name]?.trim());
if (missing.length > 0) {
  console.error(`Missing environment variables: ${missing.join(", ")}`);
  process.exit(1);
}

const worker = JSON.parse(
  readFileSync(path.join(APP_DIR, "worker.json"), "utf8")
);
const serverDir = path.join(APP_DIR, "server");
const stateDir = path.join(DATA_DIR, "state");
mkdirSync(stateDir, { recursive: true });

const bindings = Object.fromEntries(
  REQUIRED_ENV.map((name) => [name, process.env[name].trim()])
);
bindings.GITHUB_APP_PRIVATE_KEY = process.env.GITHUB_APP_PRIVATE_KEY.replaceAll(
  "\\n",
  "\n"
);

const mf = new Miniflare({
  host: "0.0.0.0",
  port: PORT,
  upstream: bindings.BETTER_AUTH_URL,
  d1Persist: path.join(stateDir, "d1"),
  kvPersist: path.join(stateDir, "kv"),
  r2Persist: path.join(stateDir, "r2"),
  cachePersist: path.join(stateDir, "cache"),
  log: new Log(LogLevel.INFO),
  workers: [
    {
      name: "diffkit",
      compatibilityDate: worker.compatibilityDate,
      compatibilityFlags: worker.compatibilityFlags,
      modules: workerModules(serverDir),
      modulesRoot: serverDir,
      assets: {
        directory: path.join(APP_DIR, "client"),
        routerConfig: { has_user_worker: true },
      },
      d1Databases: { [worker.d1]: "diffkit" },
      kvNamespaces: { [worker.kv]: "diffkit" },
      r2Buckets: { [worker.r2]: "diffkit" },
      versionMetadata: worker.versionMetadata,
      bindings,
    },
  ],
});

await mf.ready;
await applyMigrations(await mf.getD1Database(worker.d1));
console.log(`DiffKit listening on :${PORT} for ${bindings.BETTER_AUTH_URL}`);

setTimeout(runMaintenance, 10_000);
setInterval(runMaintenance, 5 * 60_000);

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, async () => {
    await mf.dispose().catch(() => undefined);
    process.exit(0);
  });
}

function workerModules(root) {
  const chunks = readdirSync(root, { recursive: true })
    .map((file) => String(file).split(path.sep).join("/"))
    .filter((file) => MODULE_FILE.test(file) && file !== "index.js")
    .sort();
  return ["index.js", ...chunks].map((file) => ({
    type: "ESModule",
    path: path.join(root, file),
  }));
}

async function applyMigrations(db) {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)"
  );
  const { results } = await db.prepare("SELECT name FROM d1_migrations").all();
  const applied = new Set(results.map((row) => row.name));
  const migrationsDir = path.join(APP_DIR, "migrations");
  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }
    const statements = readFileSync(path.join(migrationsDir, file), "utf8")
      .split("--> statement-breakpoint")
      .map((sql) => sql.trim())
      .filter(Boolean)
      .map((sql) => db.prepare(sql));
    await db.batch([
      ...statements,
      db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").bind(file),
    ]);
    console.log(`Applied migration ${file}`);
  }
}

async function runMaintenance() {
  try {
    const instance = await mf.getWorker();
    await instance.scheduled({ cron: CRON, scheduledTime: new Date() });
  } catch (error) {
    console.error("Maintenance run failed:", error);
  }
}
