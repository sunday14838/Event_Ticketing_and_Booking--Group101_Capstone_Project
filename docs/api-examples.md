# API examples

The server defaults to `http://localhost:3000`. Set a private `JWT_SECRET`
environment variable before starting the server. Signup and login return a
signed bearer token; use the token for protected calls.

## Sign up

```sh
curl -i -X POST http://localhost:3000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"organizer@example.com","password":"correct-horse-42","role":"organizer"}'
```

The response contains the public user and token, but never the password or its
hash.

## Log in and inspect the session

```sh
curl -i -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"organizer@example.com","password":"correct-horse-42"}'
```

Use the returned token in `Authorization: Bearer TOKEN`. The token expires
after one hour.

```sh
curl -i http://localhost:3000/api/auth/me \
  -H "Authorization: Bearer ORGANIZER_TOKEN"
```

## Create an event

```sh
curl -i -X POST http://localhost:3000/api/events \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ORGANIZER_TOKEN" \
  -d '{"title":"Lagos Jazz Night","city":"Lagos","venue":"Civic Centre","date":"2027-03-20T17:00:00.000Z"}'
```

## Add a ticket tier

```sh
curl -i -X POST http://localhost:3000/api/events/EVENT_ID/tiers \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ORGANIZER_TOKEN" \
  -d '{"name":"General","priceCents":5000,"capacity":100}'
```

## Publish the event

```sh
curl -i -X POST http://localhost:3000/api/events/EVENT_ID/publish \
  -H "Authorization: Bearer ORGANIZER_TOKEN"
```

Unpublish an event owned by the organizer:

```sh
curl -i -X POST http://localhost:3000/api/events/EVENT_ID/unpublish \
  -H "Authorization: Bearer ORGANIZER_TOKEN"
```

## Search published events

```sh
curl -i "http://localhost:3000/api/events?q=jazz&city=lagos&maxPriceCents=6000&sortBy=price"
```

An event's public detail and ticket tiers are available at
`GET /api/events/EVENT_ID`.

## Book tickets

```sh
curl -i -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ATTENDEE_TOKEN" \
  -d '{"eventId":"EVENT_ID","tierId":"TIER_ID","quantity":2}'
```

## List or read my bookings

```sh
curl -i http://localhost:3000/api/bookings \
  -H "Authorization: Bearer ATTENDEE_TOKEN"

curl -i http://localhost:3000/api/bookings/BOOKING_REFERENCE \
  -H "Authorization: Bearer ATTENDEE_TOKEN"
```

## Pay for a booking

```sh
curl -i -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/pay \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ATTENDEE_TOKEN" \
  -d '{"decline":false}'
```

Set `decline` to `true` to exercise a declined payment; the booking remains
pending and can be retried.

## Cancel an unpaid booking

```sh
curl -i -X POST http://localhost:3000/api/bookings/PENDING_BOOKING_REFERENCE/cancel \
  -H "Authorization: Bearer ATTENDEE_TOKEN"
```

The cancellation example needs a different, still-pending booking reference;
the booking paid in the previous example is no longer cancellable.
