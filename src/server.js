import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { PORT } from "./config.js";
import { createHttpServer } from "./http/app.js";

export function startServer(port = PORT) {
  const server = createHttpServer();

  server.listen(port, () => {
    console.log(`Event ticketing server listening on port ${port}`);
  });

  return server;
}

const invokedPath = process.argv[1];

if (invokedPath && pathToFileURL(resolve(invokedPath)).href === import.meta.url) {
  startServer();
}
