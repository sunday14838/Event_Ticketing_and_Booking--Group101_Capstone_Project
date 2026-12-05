import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { PORT } from "./config.js";
import { createHttpServer } from "./http/app.js";
import { createMemoryRepository } from "./repositories/memory.js";
import { createEventService } from "./services/eventService.js";
import { createBookingService } from "./services/bookingService.js";
import { charge } from "./lib/mockPaymentGateway.js";

export function startServer(port = PORT) {
  const repository = createMemoryRepository();
  const eventService = createEventService(repository);
  const bookingService = createBookingService(repository, { charge });
  const server = createHttpServer({ eventService, bookingService });

  server.listen(port, () => {
    console.log(`Event ticketing server listening on port ${port}`);
  });

  return server;
}

const invokedPath = process.argv[1];

if (invokedPath && pathToFileURL(resolve(invokedPath)).href === import.meta.url) {
  startServer();
}
