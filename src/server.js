import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { PORT } from "./config.js";
import { createConnection } from "./db/connection.js";
import { createHttpServer } from "./http/app.js";
import { createSQLiteRepository } from "./repositories/sqlite.js";
import { createEventService } from "./services/eventService.js";
import { createBookingService } from "./services/bookingService.js";
import { createAuthService } from "./services/authService.js";
import { charge } from "./lib/mockPaymentGateway.js";

export function startServer(port = PORT) {
  const database = createConnection();
  const repository = createSQLiteRepository(database);
  const authService = createAuthService(repository);
  const eventService = createEventService(repository);
  const bookingService = createBookingService(repository, { charge });
  const server = createHttpServer({ authService, eventService, bookingService });

  server.once("close", () => database.close());
  server.listen(port, () => {
    console.log(`Event ticketing server listening on port ${port}`);
  });

  return server;
}

const invokedPath = process.argv[1];

if (invokedPath && pathToFileURL(resolve(invokedPath)).href === import.meta.url) {
  startServer();
}
