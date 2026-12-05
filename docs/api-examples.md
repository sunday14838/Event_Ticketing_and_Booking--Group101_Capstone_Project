# Build 4 API examples

The server defaults to `http://localhost:3000`. Replace the IDs below with the
IDs returned by earlier requests. The organizer and attendee IDs are temporary
identifiers supplied through `x-user-id` until Build 7.

## Create an event

```sh
curl -i -X POST http://localhost:3000/api/events \
  -H "Content-Type: application/json" \
  -H "x-user-id: organizer-1" \
  -d '{"title":"Lagos Jazz Night","city":"Lagos","venue":"Civic Centre","date":"2027-03-20T17:00:00.000Z"}'
```

## Add a ticket tier

```sh
curl -i -X POST http://localhost:3000/api/events/EVENT_ID/tiers \
  -H "Content-Type: application/json" \
  -H "x-user-id: organizer-1" \
  -d '{"name":"General","priceCents":5000,"capacity":100}'
```

## Publish the event

```sh
curl -i -X POST http://localhost:3000/api/events/EVENT_ID/publish \
  -H "x-user-id: organizer-1"
```

## Search published events

```sh
curl -i "http://localhost:3000/api/events?q=jazz&city=lagos&maxPriceCents=6000&sortBy=price"
```

## Book tickets

```sh
curl -i -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{"eventId":"EVENT_ID","tierId":"TIER_ID","quantity":2}'
```

## Pay for a booking

```sh
curl -i -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/pay \
  -H "Content-Type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{"decline":false}'
```

Set `decline` to `true` to exercise a declined payment; the booking remains
pending and can be retried.

## Cancel an unpaid booking

```sh
curl -i -X POST http://localhost:3000/api/bookings/PENDING_BOOKING_REFERENCE/cancel \
  -H "x-user-id: attendee-1"
```

The cancellation example needs a different, still-pending booking reference;
the booking paid in the previous example is no longer cancellable.
