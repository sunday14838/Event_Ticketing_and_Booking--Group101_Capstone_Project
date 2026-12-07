# Security checklist

- [ ] Keep `JWT_SECRET` and `TICKET_TOKEN_SECRET` private, distinct, and out of Git.
- [ ] Ticket QR codes contain only a signed booking reference and issued-at time.
- [ ] Check-in verifies the HMAC and admits only staff; paid bookings are changed
  to checked-in with one conditional database update.
- [ ] Public signup cannot self-assign the staff role; staff accounts are
  provisioned by an authorized operator.
- [ ] Cancelled, refunded, forged, and duplicate tickets are rejected; duplicate
  responses include the original check-in time.
- [ ] Login and check-in attempts are rate-limited per client IP.
- [ ] Responses set a restrictive Content-Security-Policy, `X-Content-Type-Options`,
  and `Referrer-Policy`.
- [ ] CI runs `npm test` on every push and pull request.
