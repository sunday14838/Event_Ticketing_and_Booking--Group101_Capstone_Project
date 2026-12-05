import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const moduleDirectory = dirname(fileURLToPath(import.meta.url));
const projectDirectory = resolve(moduleDirectory, "../..");
const DEFAULT_DATABASE_PATH = resolve(projectDirectory, "data/event-ticketing.sqlite");
const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");

export function createConnection(databasePath = DEFAULT_DATABASE_PATH) {
  const filename = databasePath === ":memory:"
    ? databasePath
    : resolve(databasePath);

  if (filename !== ":memory:") {
    mkdirSync(dirname(filename), { recursive: true });
  }

  const database = new DatabaseSync(filename);
  database.exec("PRAGMA foreign_keys = ON");
  database.exec(schema);

  return database;
}
