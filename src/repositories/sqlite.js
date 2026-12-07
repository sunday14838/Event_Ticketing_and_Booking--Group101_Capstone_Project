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
    transactionId: row.transaction_id ?? undefined,
    createdAt: row.created_at,
    checkedInAt: row.checked_in_at ?? undefined,
    expiredAt: row.expired_at ?? undefined,
    refundAmountCents: row.refund_amount_cents ?? undefined,
    refundId: row.refund_id ?? undefined
  };
}

function mapWaitlistEntry(row) {
  return {
    id: row.id,
    eventId: row.event_id,
    tierId: row.tier_id,
    attendeeId: row.attendee_id,
    quantity: row.quantity,
    status: row.status,
    joinedAt: row.joined_at,
    offeredAt: row.offered_at ?? undefined,
    offerExpiresAt: row.offer_expires_at ?? undefined,
    bookingReference: row.booking_reference ?? undefined
  };
}

const BOOKING_SELECT = "SELECT id, reference, attendee_id, event_id, tier_id, quantity, total_price_cents, status, transaction_id, created_at, checked_in_at, expired_at, refund_amount_cents, refund_id FROM bookings";
const WAITLIST_SELECT = "SELECT id, event_id, tier_id, attendee_id, quantity, status, joined_at, offered_at, offer_expires_at, booking_reference FROM waitlist_entries";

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

    async releaseSeats(tierId, quantity) {
      const result = database.prepare(
        "UPDATE ticket_tiers SET sold = sold - ? WHERE id = ? AND sold >= ?"
      ).run(quantity, tierId, quantity);
      if (result.changes === 0) {
        throw new DomainError("There are not enough reserved seats to release.", "INVALID_STATE");
      }
      return this.getTier(tierId);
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
        "INSERT INTO bookings (id, reference, attendee_id, event_id, tier_id, quantity, total_price_cents, status, transaction_id, created_at, expired_at, refund_amount_cents, refund_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(
        booking.id,
        booking.reference,
        booking.attendeeId,
        booking.eventId,
        booking.tierId,
        booking.quantity,
        booking.totalPriceCents,
        booking.status,
        booking.transactionId ?? null,
        booking.createdAt ?? new Date().toISOString(),
        booking.expiredAt ?? null,
        booking.refundAmountCents ?? null,
        booking.refundId ?? null
      );

      return this.getBooking(booking.reference);
    },

    async getBooking(reference) {
      return mapBooking(database.prepare(
        `${BOOKING_SELECT} WHERE reference = ?`
      ).get(reference.toUpperCase()));
    },

    async listBookingsForAttendee(attendeeId) {
      return database.prepare(
        `${BOOKING_SELECT} WHERE attendee_id = ? ORDER BY rowid DESC`
      ).all(attendeeId).map(mapBooking);
    },

    async listBookings() {
      return database.prepare(`${BOOKING_SELECT} ORDER BY created_at`).all().map(mapBooking);
    },

    async updateBooking(booking) {
      const result = database.prepare(
        "UPDATE bookings SET attendee_id = ?, event_id = ?, tier_id = ?, quantity = ?, total_price_cents = ?, status = ?, transaction_id = ?, created_at = ?, expired_at = ?, refund_amount_cents = ?, refund_id = ? WHERE reference = ?"
      ).run(
        booking.attendeeId,
        booking.eventId,
        booking.tierId,
        booking.quantity,
        booking.totalPriceCents,
        booking.status,
        booking.transactionId ?? null,
        booking.createdAt ?? null,
        booking.expiredAt ?? null,
        booking.refundAmountCents ?? null,
        booking.refundId ?? null,
        booking.reference.toUpperCase()
      );

      return result.changes === 0 ? null : booking;
    },

    async transitionBooking(reference, expectedStatus, changes) {
      const allowedColumns = {
        status: "status",
        transactionId: "transaction_id",
        createdAt: "created_at",
        expiredAt: "expired_at",
        refundAmountCents: "refund_amount_cents",
        refundId: "refund_id"
      };
      const assignments = [];
      const values = [];
      for (const [key, value] of Object.entries(changes)) {
        const column = allowedColumns[key];
        if (!column) {
          throw new TypeError(`Unsupported booking update field: ${key}`);
        }
        assignments.push(`${column} = ?`);
        values.push(value ?? null);
      }

      const result = database.prepare(
        `UPDATE bookings SET ${assignments.join(", ")} WHERE reference = ? AND status = ?`
      ).run(...values, reference.toUpperCase(), expectedStatus);
      return result.changes === 0
        ? null
        : this.getBooking(reference);
    },

    async transitionPaidBookingToCheckedIn(reference, checkedInAt, expectedEventId) {
      const eventCondition = expectedEventId === undefined ? "" : " AND event_id = ?";
      const values = expectedEventId === undefined
        ? [checkedInAt, reference.toUpperCase()]
        : [checkedInAt, reference.toUpperCase(), expectedEventId];
      const result = database.prepare(
        `UPDATE bookings SET status = 'checked_in', checked_in_at = ? WHERE reference = ?${eventCondition} AND status = 'paid'`
      ).run(...values);
      return result.changes === 0
        ? null
        : this.getBooking(reference);
    },

    async listExpiredPendingBookings(cutoff) {
      return database.prepare(
        `${BOOKING_SELECT} WHERE status = 'pending' AND julianday(created_at) < julianday(?) ORDER BY created_at`
      ).all(cutoff).map(mapBooking);
    },

    async createWaitlistEntry(entry) {
      try {
        database.prepare(
          "INSERT INTO waitlist_entries (id, event_id, tier_id, attendee_id, quantity, status, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).run(
          entry.id,
          entry.eventId,
          entry.tierId,
          entry.attendeeId,
          entry.quantity,
          entry.status,
          entry.joinedAt
        );
      } catch (error) {
        if (
          error.code === "SQLITE_CONSTRAINT_UNIQUE" ||
          error.code === "ERR_SQLITE_CONSTRAINT_UNIQUE"
        ) {
          throw new DomainError("You are already on this tier's waitlist.", "ALREADY_ON_WAITLIST");
        }
        throw error;
      }
      return entry;
    },

    async getWaitlistEntry(entryId) {
      return mapWaitlistEntry(database.prepare(
        `${WAITLIST_SELECT} WHERE id = ?`
      ).get(entryId));
    },

    async getActiveWaitlistEntry(tierId, attendeeId) {
      return mapWaitlistEntry(database.prepare(
        `${WAITLIST_SELECT} WHERE tier_id = ? AND attendee_id = ? AND status IN ('waiting', 'offered')`
      ).get(tierId, attendeeId));
    },

    async listWaitingWaitlistEntries(tierId) {
      return database.prepare(
        `${WAITLIST_SELECT} WHERE tier_id = ? AND status = 'waiting' ORDER BY joined_at, rowid`
      ).all(tierId).map(mapWaitlistEntry);
    },

    async transitionWaitlistEntry(entryId, expectedStatus, changes) {
      const allowedColumns = {
        status: "status",
        offeredAt: "offered_at",
        offerExpiresAt: "offer_expires_at",
        bookingReference: "booking_reference"
      };
      const assignments = [];
      const values = [];
      for (const [key, value] of Object.entries(changes)) {
        const column = allowedColumns[key];
        if (!column) {
          throw new TypeError(`Unsupported waitlist update field: ${key}`);
        }
        assignments.push(`${column} = ?`);
        values.push(value ?? null);
      }

      const result = database.prepare(
        `UPDATE waitlist_entries SET ${assignments.join(", ")} WHERE id = ? AND status = ?`
      ).run(...values, entryId, expectedStatus);
      return result.changes === 0
        ? null
        : this.getWaitlistEntry(entryId);
    },

    async listWaitlistOffersForAttendee(attendeeId) {
      return database.prepare(
        `${WAITLIST_SELECT} WHERE attendee_id = ? AND status = 'offered' ORDER BY offered_at`
      ).all(attendeeId).map(mapWaitlistEntry);
    },

    async listExpiredWaitlistOffers(cutoff) {
      return database.prepare(
        `${WAITLIST_SELECT} WHERE status = 'offered' AND julianday(offer_expires_at) <= julianday(?) ORDER BY offer_expires_at`
      ).all(cutoff).map(mapWaitlistEntry);
    }
  };
}
