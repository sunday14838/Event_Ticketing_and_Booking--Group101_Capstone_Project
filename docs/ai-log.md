# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

### Prompt 2:
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

## Build 6

### Prompt 1: Build 6 frontend prompt (docs/build-6.md)
- **What I asked:** Build the plain HTML/CSS/JavaScript frontend on mock data with browsing, filtering, sorting, ticket booking, checkout countdown, mock payment, and accessibility basics.
- **What came back:** The public pages and ES modules implementing those screens and mock API behavior.
- **What was wrong (or "nothing"):** Nothing was wrong; implementation details that could not be sourced from the documentation were kept minimal, such as a 10-minute in-browser seat hold countdown and an explicit decline checkbox.

## Build 7

### Prompt 1: Build 7 authentication prompt (docs/build-7.md)
- **What I asked:** Add password hashing, signed expiring tokens, server-side role checks, private booking access, and connected login, tickets, and organizer pages.
- **What came back:** Authentication and role-protected API routes, persistence for user credentials, and browser pages using bearer tokens.
- **What was wrong (or "nothing"):** The Build 7 story says another attendee gets `FORBIDDEN`, while the explicit prompt says that person's booking must return `NOT_FOUND`; the explicit prompt was followed to avoid revealing whether a booking exists. Browser testing also found that the login page disabled controls before reading `FormData`, so signup submitted an empty object; serialization was moved before disabling the controls. The organizer's seat-count label was renamed after a browser locator exposed an ambiguous label match.

## Build 8

### Prompt 1: Build 8 refunds and waitlist prompt (docs/build-8.md)
- **What I asked:** Add a controllable clock, exact refund policy boundaries, paid-booking cancellation with one-time seat release, FIFO waitlist offers and expiry, pending-booking maintenance, and the related UI and tests.
- **What came back:** Refund calculations and cancellation, persistent waitlist entries and held offers, maintenance expiry handling, waitlist/refund API routes, attendee UI controls, and focused behavior tests.
- **What was wrong (or "nothing"):** The prompt did not specify booking-hold or waitlist-offer durations, so both were set to 15 minutes. An initial API test adjustment counted refunds as payment charges; the test was corrected to assert charge and refund calls separately. The complete test suite passes.
