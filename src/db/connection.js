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
  migrateBookingColumns(database);

  return database;
}

function migrateBookingColumns(database) {
  const bookingColumns = new Set(
    database.prepare("PRAGMA table_info(bookings)").all().map((column) => column.name)
  );
  const additions = [
    ["created_at", "TEXT"],
    ["checked_in_at", "TEXT"],
    ["expired_at", "TEXT"],
    ["refund_amount_cents", "INTEGER"],
    ["refund_id", "TEXT"]
  ];

  for (const [name, type] of additions) {
    if (!bookingColumns.has(name)) {
      database.exec(`ALTER TABLE bookings ADD COLUMN ${name} ${type}`);
    }
  }

  database.exec(
    "UPDATE bookings SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL"
  );
  database.exec(
    "CREATE INDEX IF NOT EXISTS bookings_pending_created_at ON bookings (status, created_at)"
  );
}
