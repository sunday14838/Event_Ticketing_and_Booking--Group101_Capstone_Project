import { readFile, realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { DomainError } from "../domain/errors.js";
import { requireRole, requireUser } from "./guards.js";
import { createRouter } from "./router.js";
import { registerAuthRoutes } from "../routes/auth.js";
import { applySecurityHeaders } from "./securityHeaders.js";
import { createRateLimiter } from "../lib/rateLimit.js";

const DEFAULT_PUBLIC_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../public"
);
const MAX_JSON_BYTES = 1024 * 1024;
const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp"
};
const ERROR_STATUS = {
  INVALID_JSON: 400,
  INVALID_PATH: 400,
  VALIDATION: 400,
  REQUEST_TOO_LARGE: 413,
  INVALID_TRANSITION: 409,
  INVALID_STATE: 409,
  NOT_FOUND: 404,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  EMAIL_TAKEN: 409,
  FORBIDDEN: 403,
  SOLD_OUT: 409,
  PAYMENT_DECLINED: 402,
  EVENT_STARTED: 409,
  REFUND_FAILED: 502,
  BOOKING_EXPIRED: 410,
  OFFER_EXPIRED: 410,
  INVALID: 400,
  DUPLICATE_SCAN: 409,
  BOOKING_CANCELLED: 409,
  BOOKING_REFUNDED: 409,
  EVENT_MISMATCH: 409,
  RATE_LIMITED: 429,
  NOT_SOLD_OUT: 409,
  ALREADY_ON_WAITLIST: 409
};

function sendJson(response, status, value, headOnly = false) {
  const body = Buffer.from(JSON.stringify(value));

  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": body.length
  });
  response.end(headOnly ? undefined : body);
}

function sendError(response, error, headOnly = false) {
  const knownError = error instanceof DomainError;

  if (!knownError) {
    console.error(error);
  }

  const code = knownError ? error.code : "INTERNAL_ERROR";
  const message = knownError ? error.message : "An internal server error occurred.";
  const errorBody = { code, message, ...(knownError ? error.details : {}) };
  sendJson(
    response,
    knownError ? (ERROR_STATUS[code] ?? 400) : 500,
    { error: errorBody },
    headOnly
  );
}

async function readJsonBody(request) {
  const contentType = request.headers["content-type"]?.split(";")[0].trim().toLowerCase();

  if (
    contentType !== "application/json" &&
    !contentType?.endsWith("+json")
  ) {
    return undefined;
  }

  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of request) {
    totalBytes += chunk.length;

    if (totalBytes > MAX_JSON_BYTES) {
      throw new DomainError(
        "JSON request body is too large.",
        "REQUEST_TOO_LARGE"
      );
    }

    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new DomainError("Request body must contain valid JSON.", "INVALID_JSON");
  }
}

function isWithinDirectory(directory, target) {
  const pathFromDirectory = relative(directory, target);

  return (
    pathFromDirectory === "" ||
    (
      pathFromDirectory !== ".." &&
      !pathFromDirectory.startsWith(`..${sep}`) &&
      !isAbsolute(pathFromDirectory)
    )
  );
}

async function getPublicFile(publicDir, pathname) {
  if (pathname.includes("\\") || pathname.includes("\0")) {
    return null;
  }

  const root = resolve(publicDir);
  const requestedPath = pathname === "/" ? "/index.html" : pathname;
  let candidate = resolve(root, `.${requestedPath}`);

  if (!isWithinDirectory(root, candidate)) {
    return null;
  }

  let canonicalRoot;
  let canonicalFile;

  try {
    canonicalRoot = await realpath(root);
    canonicalFile = await realpath(candidate);

    if (!isWithinDirectory(canonicalRoot, canonicalFile)) {
      return null;
    }

    if ((await stat(canonicalFile)).isDirectory()) {
      candidate = resolve(canonicalFile, "index.html");
      canonicalFile = await realpath(candidate);
    }

    if (!isWithinDirectory(canonicalRoot, canonicalFile)) {
      return null;
    }

    const fileInfo = await stat(canonicalFile);

    if (!fileInfo.isFile()) {
      return null;
    }

    return {
      body: await readFile(canonicalFile),
      contentType: CONTENT_TYPES[extname(canonicalFile).toLowerCase()] ??
        "application/octet-stream"
    };
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") {
      return null;
    }

    throw error;
  }
}

function sendStaticFile(response, file, headOnly = false) {
  response.writeHead(200, {
    "content-type": file.contentType,
    "content-length": file.body.length
  });
  response.end(headOnly ? undefined : file.body);
}

export function createApp({
  publicDir = DEFAULT_PUBLIC_DIR,
  eventService,
  bookingService,
  authService,
  waitlistService,
  checkinService
} = {}) {
  const router = createRouter();
  const loginRateLimiter = createRateLimiter({ limit: 5, windowMs: 15 * 60 * 1000 });
  const checkinRateLimiter = createRateLimiter({ limit: 30, windowMs: 60 * 1000 });

  router.add("GET", "/health", () => ({
    status: 200,
    body: { status: "ok" }
  }));

  if (eventService || bookingService || authService) {
    if (!eventService || !bookingService || !authService) {
      throw new TypeError("Event, booking, and auth services are required.");
    }

    registerAuthRoutes(router, authService, loginRateLimiter);

    router.add("POST", "/api/events", async ({ request, body }) => ({
      status: 201,
      body: await eventService.createEvent(
        requireRole(requireUser(request), "organizer").id,
        body
      )
    }));

    router.add("POST", "/api/events/:id/tiers", async ({ request, params, body }) => ({
      status: 201,
      body: await eventService.addTier(
        requireRole(requireUser(request), "organizer").id,
        params.id,
        body
      )
    }));

    router.add("POST", "/api/events/:id/publish", async ({ request, params }) => ({
      status: 200,
      body: await eventService.publishEvent(
        requireRole(requireUser(request), "organizer").id,
        params.id
      )
    }));

    router.add("POST", "/api/events/:id/unpublish", async ({ request, params }) => ({
      status: 200,
      body: await eventService.unpublishEvent(
        requireRole(requireUser(request), "organizer").id,
        params.id
      )
    }));

    router.add("GET", "/api/events", async ({ query }) => {
      const criteria = {};

      for (const key of ["q", "city", "from", "to", "maxPriceCents", "onlyAvailable"]) {
        if (query.has(key)) {
          criteria[key] = query.get(key);
        }
      }

      return {
        status: 200,
        body: await eventService.listEvents(
          criteria,
          query.get("sortBy") ?? "date"
        )
      };
    });

    router.add("GET", "/api/events/:id", async ({ params }) => ({
      status: 200,
      body: await eventService.getEvent(params.id)
    }));

    router.add("POST", "/api/bookings", async ({ request, body }) => ({
      status: 201,
      body: await bookingService.createBooking(
        requireRole(requireUser(request), "attendee").id,
        body
      )
    }));

    router.add("GET", "/api/bookings", async ({ request }) => {
      const bookings = await bookingService.listBookings(
        requireRole(requireUser(request), "attendee").id
      );
      return {
        status: 200,
        body: checkinService
          ? bookings.map((booking) => booking.status === "paid"
            ? { ...booking, ticketCode: checkinService.createCode(booking) }
            : booking)
          : bookings
      };
    });

    router.add("GET", "/api/bookings/:reference", async ({ request, params }) => ({
      status: 200,
      body: await bookingService.getBooking(
        requireRole(requireUser(request), "attendee").id,
        params.reference
      )
    }));

    router.add("GET", "/api/bookings/:reference/refund", async ({ request, params }) => ({
      status: 200,
      body: await bookingService.getRefundQuote(
        requireRole(requireUser(request), "attendee").id,
        params.reference
      )
    }));

    router.add("POST", "/api/bookings/:reference/pay", async ({ request, params, body }) => ({
      status: 200,
      body: await bookingService.payBooking(
        requireRole(requireUser(request), "attendee").id,
        params.reference,
        body
      )
    }));

    router.add("POST", "/api/bookings/:reference/cancel", async ({ request, params }) => ({
      status: 200,
      body: await bookingService.cancelBooking(
        requireRole(requireUser(request), "attendee").id,
        params.reference
      )
    }));

    if (waitlistService) {
      router.add("POST", "/api/waitlist", async ({ request, body }) => ({
        status: 201,
        body: await waitlistService.join(
          requireRole(requireUser(request), "attendee").id,
          body
        )
      }));

      router.add("GET", "/api/waitlist/offers", async ({ request }) => ({
        status: 200,
        body: await waitlistService.listOffers(
          requireRole(requireUser(request), "attendee").id
        )
      }));

      router.add("POST", "/api/waitlist/:entryId/accept", async ({ request, params }) => ({
        status: 201,
        body: await waitlistService.accept(
          requireRole(requireUser(request), "attendee").id,
          params.entryId
        )
      }));
    }

    if (checkinService) {
      router.add("POST", "/api/checkin", async ({ request, body }) => {
        checkinRateLimiter.consume(request.socket.remoteAddress ?? "unknown");
        requireRole(requireUser(request), "staff");
        if (typeof body?.eventId !== "string" || body.eventId.trim().length === 0) {
          throw new DomainError("Event id is required for check-in.", "VALIDATION");
        }
        return {
          status: 200,
          body: await checkinService.checkIn(body?.code, body.eventId)
        };
      });
    }
  }

  return async function app(request, response) {
    const headOnly = request.method === "HEAD";
    applySecurityHeaders(response);

    try {
      let url;

      try {
        url = new URL(request.url ?? "/", "http://localhost");
      } catch {
        throw new DomainError("Request URL is invalid.", "INVALID_PATH");
      }

      let pathname;

      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        throw new DomainError("Request path is invalid.", "INVALID_PATH");
      }

      const body = await readJsonBody(request);
      const match = router.match(request.method, pathname);

      if (match) {
        const result = await match.handler({
          request,
          params: match.params,
          query: url.searchParams,
          body
        });

        sendJson(response, result?.status ?? 200, result?.body ?? result, headOnly);
        return;
      }

      if (pathname === "/api" || pathname.startsWith("/api/")) {
        sendError(
          response,
          new DomainError("API route not found.", "NOT_FOUND"),
          headOnly
        );
        return;
      }

      if (request.method === "GET" || headOnly) {
        const file = await getPublicFile(publicDir, pathname);

        if (file) {
          sendStaticFile(response, file, headOnly);
          return;
        }
      }

      sendError(
        response,
        new DomainError("Resource not found.", "NOT_FOUND"),
        headOnly
      );
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }

      sendError(response, error, headOnly);
    }
  };
}

export function createHttpServer(options) {
  return createServer(createApp(options));
}
