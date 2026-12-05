# Build 3 Architecture

## Application layers

```mermaid
flowchart TD
  Routes[HTTP routes] --> Services[Application services]
  Services --> Rules[Domain rules]
  Services --> Repositories[Repositories]
  Repositories --> Database[Database]
```

- **HTTP routes** may validate transport details and call services; they may not contain business rules or access the database directly.
- **Application services** may coordinate domain rules and repositories; they may not handle HTTP details or depend on route handlers.
- **Domain rules** may enforce business invariants; they may not depend on services, repositories, databases, or HTTP.
- **Repositories** may load and save data through the database; they may not decide business policy or call services.
- **Database** may persist data; it may not call application layers.

## Data model

```mermaid
erDiagram
  USERS ||--o{ EVENTS : organizes
  EVENTS ||--|{ TICKET_TIERS : offers
  USERS ||--o{ BOOKINGS : makes
  TICKET_TIERS ||--o{ BOOKINGS : reserves

  USERS {
    string id PK
    string name
    string email
    string role
  }
  EVENTS {
    string id PK
    string organizer_id FK
    string title
    string city
    string venue
    datetime date
    string status
  }
  TICKET_TIERS {
    string id PK
    string event_id FK
    string name
    integer price_cents
    integer capacity
    integer sold
  }
  BOOKINGS {
    string id PK
    string attendee_id FK
    string tier_id FK
    integer quantity
    integer total_cents
    string status
  }
```

## Booking life cycle

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> paid
  pending --> cancelled
  paid --> checked_in
  paid --> refunded
  paid --> cancelled
  cancelled --> [*]
  refunded --> [*]
  checked_in --> [*]
```
