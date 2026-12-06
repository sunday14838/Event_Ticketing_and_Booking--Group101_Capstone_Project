import { DomainError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { searchEvents } from "../domain/eventSearch.js";

function requireUserId(userId) {
  if (typeof userId !== "string" || userId.trim().length === 0) {
    throw new DomainError("An authenticated user is required.", "UNAUTHENTICATED");
  }

  return userId.trim();
}

function requireObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new DomainError(`${label} must be an object.`, "VALIDATION");
  }
}

function isValidIsoDate(value) {
  if (typeof value !== "string") {
    return false;
  }

  const match = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/.exec(value);

  if (!match || !Number.isFinite(Date.parse(value))) {
    return false;
  }

  const [year, month, day] = match[1].split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function assertOwner(event, userId) {
  if (event.organizerId !== userId) {
    throw new DomainError("Only the event organizer can change this event.", "FORBIDDEN");
  }
}

function normalizeSearchCriteria(criteria) {
  const normalized = { ...criteria };

  if (typeof normalized.maxPriceCents === "string") {
    normalized.maxPriceCents = /^-?\d+(?:\.\d+)?$/.test(normalized.maxPriceCents)
      ? Number(normalized.maxPriceCents)
      : Number.NaN;
  }

  if (normalized.onlyAvailable === "true") {
    normalized.onlyAvailable = true;
  } else if (normalized.onlyAvailable === "false") {
    normalized.onlyAvailable = false;
  }

  return normalized;
}

export function createEventService(repository) {
  return {
    async createEvent(userId, details) {
      const organizerId = requireUserId(userId);
      requireObject(details, "Event details");

      const { title, city, venue, date } = details;

      if (typeof title !== "string" || title.trim().length === 0) {
        throw new DomainError("Event title is required.", "VALIDATION");
      }

      if (typeof city !== "string" || city.trim().length === 0) {
        throw new DomainError("Event city is required.", "VALIDATION");
      }

      if (typeof venue !== "string" || venue.trim().length === 0) {
        throw new DomainError("Event venue is required.", "VALIDATION");
      }

      if (!isValidIsoDate(date)) {
        throw new DomainError("Event date must be a valid ISO date.", "VALIDATION");
      }

      return repository.createEvent({
        id: newId(),
        organizerId,
        title: title.trim(),
        city: city.trim(),
        venue: venue.trim(),
        date,
        published: false
      });
    },

    async addTier(userId, eventId, details) {
      const organizerId = requireUserId(userId);
      requireObject(details, "Ticket tier details");

      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found.", "NOT_FOUND");
      }

      assertOwner(event, organizerId);

      if (event.published) {
        throw new DomainError("Ticket tiers can only be added to draft events.", "INVALID_STATE");
      }

      const { name, capacity, priceCents } = details;

      if (typeof name !== "string" || name.trim().length === 0) {
        throw new DomainError("Ticket tier name is required.", "VALIDATION");
      }

      if (!Number.isSafeInteger(capacity) || capacity < 1) {
        throw new DomainError("Capacity must be a positive whole number.", "VALIDATION");
      }

      if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
        throw new DomainError("Price must be a non-negative whole number of cents.", "VALIDATION");
      }

      return repository.createTier({
        id: newId(),
        eventId,
        name: name.trim(),
        capacity,
        sold: 0,
        available: capacity,
        priceCents
      });
    },

    async publishEvent(userId, eventId) {
      const organizerId = requireUserId(userId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found.", "NOT_FOUND");
      }

      assertOwner(event, organizerId);

      if ((await repository.listTiersForEvent(eventId)).length === 0) {
        throw new DomainError(
          "An event must have at least one ticket tier before publishing.",
          "INVALID_STATE"
        );
      }

      return repository.updateEvent({ ...event, published: true });
    },

    async unpublishEvent(userId, eventId) {
      const organizerId = requireUserId(userId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError("Event not found.", "NOT_FOUND");
      }

      assertOwner(event, organizerId);
      return repository.updateEvent({ ...event, published: false });
    },

    async listEvents(criteria = {}, sortBy = "date") {
      requireObject(criteria, "Search criteria");

      const publishedEvents = (await repository.listEvents())
        .filter((event) => event.published);

      const summaries = await Promise.all(publishedEvents.map(async (event) => ({
        id: event.id,
        title: event.title,
        city: event.city,
        venue: event.venue,
        date: event.date,
        published: true,
        tiers: await repository.listTiersForEvent(event.id)
      })));

      return searchEvents(summaries, normalizeSearchCriteria(criteria), sortBy);
    },

    async getEvent(eventId) {
      const event = await repository.getEvent(eventId);
      if (!event || !event.published) {
        throw new DomainError("Event not found.", "NOT_FOUND");
      }

      return {
        ...event,
        tiers: await repository.listTiersForEvent(eventId)
      };
    }
  };
}
