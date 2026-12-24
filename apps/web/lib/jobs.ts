import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { type Job, failure, pipeline, publicStatus } from "@tinyhuman/generation/server";

let connection: DatabaseSync | undefined;
function db() {
  if (!connection) {
    mkdirSync(".data", { recursive: true, mode: 0o700 });
    connection = new DatabaseSync(".data/jobs.sqlite");
    connection.exec(`
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, state TEXT NOT NULL, created INTEGER NOT NULL);
    `);
  }
  return connection;
}

const day = 86400000;

export function checkRequest(request: Request) {
  const origin = request.headers.get("origin");
  // Next can use the server bind address for request.url even on localhost.
  if (!origin || origin !== new URL(request.url).protocol + "//" + request.headers.get("host")) {
    return Response.json({ message: "Use this tool from its own site." }, { status: 403 });
  }
  if (!process.env.FAL_KEY?.trim()) {
    return Response.json(
      {
        message:
          "Add FAL_KEY to apps/web/.env.local and restart the app to enable generation. You can still explore and export the samples.",
      },
      { status: 503 },
    );
  }
}

export function save(job: Job) {
  const id = randomUUID();
  db()
    .prepare("DELETE FROM jobs WHERE created < ?")
    .run(Date.now() - day);
  db().prepare("INSERT INTO jobs VALUES (?, ?, ?)").run(id, JSON.stringify(job), Date.now());
  return { id, ...publicStatus(job) };
}

export async function advance(id: string, approve = false) {
  const read = () =>
    db()
      .prepare("SELECT state FROM jobs WHERE id = ? AND created >= ?")
      .get(id, Date.now() - day)?.state as string | undefined;
  let state = read();
  if (!state) return;
  const swap = (next: Job) => {
    const updated = JSON.stringify(next);
    const { changes } = db()
      .prepare("UPDATE jobs SET state = ? WHERE id = ? AND state = ?")
      .run(updated, id, state!);
    if (changes) state = updated;
    return !!changes;
  };
  try {
    const next = await pipeline().poll(JSON.parse(state), swap, approve);
    if (JSON.stringify(next) !== state) swap(next);
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (!status || status >= 500 || status === 429) throw error;
    swap(failure(error));
  }
  const current = read();
  return current ? publicStatus(JSON.parse(current)) : undefined;
}
