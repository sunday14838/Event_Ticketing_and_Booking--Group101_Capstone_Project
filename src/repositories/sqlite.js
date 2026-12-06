import { DomainError } from "../domain/errors.js";

function mapEvent(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    date: row.date,
    published: row.published === 1
  };
}

function mapTier(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    sold: row.sold,
    available: row.capacity - row.sold
  };
}

function mapBooking(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    reference: row.reference,
    attendeeId: row.attendee_id,
    eventId: row.event_id,
    tierId: row.tier_id,
    quantity: row.quantity,
    totalPriceCents: row.total_price_cents,
    status: row.status,
    transactionId: row.transaction_id ?? undefined
  };
}

function insertUser(database, userId, role) {
  database.prepare(
    "INSERT OR IGNORE INTO users (id, name, email, role) VALUES (?, ?, ?, ?)"
  ).run(userId, userId, `${userId}@example.invalid`, role);
}

export function createSQLiteRepository(database) {
  return {
    async createUser(user) {
      database.exec("BEGIN IMMEDIATE");
      try {
        database.prepare(
          "INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, ?)"
        ).run(user.id, user.email, user.email, user.role);
        database.prepare(
          "INSERT INTO user_credentials (user_id, password_hash) VALUES (?, ?)"
        ).run(user.id, user.passwordHash);
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
          throw new DomainError("An account with this email already exists.", "EMAIL_TAKEN");
        }
        throw error;
      }
      return user;
    },

    async getUserByEmail(email) {
      const row = database.prepare(
        "SELECT u.id, u.email, u.role, c.password_hash FROM users u JOIN user_credentials c ON c.user_id = u.id WHERE u.email = ?"
      ).get(email);
      return row
        ? { id: row.id, email: row.email, role: row.role, passwordHash: row.password_hash }
        : null;
    },

    async getUserById(userId) {
      const row = database.prepare(
        "SELECT id, email, role FROM users WHERE id = ?"
      ).get(userId);
      return row ? { id: row.id, email: row.email, role: row.role } : null;
    },

    async createEvent(event) {
      insertUser(database, event.organizerId, "organizer");
      database.prepare(
        "INSERT INTO events (id, organizer_id, title, city, venue, date, published) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(
        event.id,
        event.organizerId,
        event.title,
        event.city,
        event.venue,
        event.date,
        event.published ? 1 : 0
      );

      return event;
    },

    async getEvent(eventId) {
      return mapEvent(database.prepare(
        "SELECT id, organizer_id, title, city, venue, date, published FROM events WHERE id = ?"
      ).get(eventId));
    },

    async updateEvent(event) {
      const result = database.prepare(
        "UPDATE events SET organizer_id = ?, title = ?, city = ?, venue = ?, date = ?, published = ? WHERE id = ?"
      ).run(
        event.organizerId,
        event.title,
        event.city,
        event.venue,
        event.date,
        event.published ? 1 : 0,
        event.id
      );

      return result.changes === 0 ? null : event;
    },

    async listEvents() {
      return database.prepare(
        "SELECT id, organizer_id, title, city, venue, date, published FROM events"
      ).all().map(mapEvent);
    },

    async createTier(tier) {
      database.prepare(
        "INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold) VALUES (?, ?, ?, ?, ?, ?)"
      ).run(
        tier.id,
        tier.eventId,
        tier.name,
        tier.priceCents,
        tier.capacity,
        tier.sold
      );

      return tier;
    },

    async getTier(tierId) {
      return mapTier(database.prepare(
        "SELECT id, event_id, name, price_cents, capacity, sold FROM ticket_tiers WHERE id = ?"
      ).get(tierId));
    },

    async reserveSeats(tierId, quantity) {
      const result = database.prepare(
        "UPDATE ticket_tiers SET sold = sold + ? WHERE id = ? AND sold + ? <= capacity"
      ).run(quantity, tierId, quantity);

      if (result.changes === 0) {
        throw new DomainError("There are not enough tickets available.", "SOLD_OUT");
      }

      return true;
    },

    async updateTier(tier) {
      const result = database.prepare(
        "UPDATE ticket_tiers SET event_id = ?, name = ?, price_cents = ?, capacity = ?, sold = ? WHERE id = ?"
      ).run(
        tier.eventId,
        tier.name,
        tier.priceCents,
        tier.capacity,
        tier.sold,
        tier.id
      );

      return result.changes === 0 ? null : tier;
    },

    async listTiersForEvent(eventId) {
      return database.prepare(
        "SELECT id, event_id, name, price_cents, capacity, sold FROM ticket_tiers WHERE event_id = ?"
      ).all(eventId).map(mapTier);
    },

    async createBooking(booking) {
      insertUser(database, booking.attendeeId, "attendee");
      database.prepare(
        "INSERT INTO bookings (id, reference, attendee_id, event_id, tier_id, quantity, total_price_cents, status, transaction_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(
        booking.id,
        booking.reference,
        booking.attendeeId,
        booking.eventId,
        booking.tierId,
        booking.quantity,
        booking.totalPriceCents,
        booking.status,
        booking.transactionId ?? null
      );

      return booking;
    },

    async getBooking(reference) {
      return mapBooking(database.prepare(
        "SELECT id, reference, attendee_id, event_id, tier_id, quantity, total_price_cents, status, transaction_id FROM bookings WHERE reference = ?"
      ).get(reference.toUpperCase()));
    },

    async listBookingsForAttendee(attendeeId) {
      return database.prepare(
        "SELECT id, reference, attendee_id, event_id, tier_id, quantity, total_price_cents, status, transaction_id FROM bookings WHERE attendee_id = ? ORDER BY rowid DESC"
      ).all(attendeeId).map(mapBooking);
    },

    async updateBooking(booking) {
      const result = database.prepare(
        "UPDATE bookings SET attendee_id = ?, event_id = ?, tier_id = ?, quantity = ?, total_price_cents = ?, status = ?, transaction_id = ? WHERE reference = ?"
      ).run(
        booking.attendeeId,
        booking.eventId,
        booking.tierId,
        booking.quantity,
        booking.totalPriceCents,
        booking.status,
        booking.transactionId ?? null,
        booking.reference.toUpperCase()
      );

      return result.changes === 0 ? null : booking;
    }
  };
}
