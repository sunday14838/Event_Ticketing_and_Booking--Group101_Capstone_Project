import test from "node:test";
import assert from "node:assert/strict";

import "../public/js/qr.js";
import { signTicketToken } from "../src/lib/ticketToken.js";

process.env.JWT_SECRET = "qr-test-login-secret";
process.env.TICKET_TOKEN_SECRET = "qr-test-ticket-secret";

test("QR encoder draws a quiet-zone canvas for a signed ticket-sized string", async () => {
  const fills = [];
  const context = {
    fillStyle: "",
    fillRect(x, y, width, height) {
      fills.push({ color: this.fillStyle, x, y, width, height });
    }
  };
  const canvas = {
    getContext(type) {
      assert.equal(type, "2d");
      return context;
    }
  };

  const ticketCode = signTicketToken("ABCD2345");
  const result = await globalThis.QRCode.toCanvas(canvas, ticketCode);

  assert.equal(result, canvas);
  assert.ok(new TextEncoder().encode(ticketCode).length <= 106);
  assert.equal(canvas.width, 270);
  assert.equal(canvas.height, 270);
  assert.equal(fills[0].color, "#ffffff");
  assert.ok(fills.some((fill) => fill.color === "#000000"));
  assert.ok(fills.every((fill) =>
    fill.x >= 0 &&
    fill.y >= 0 &&
    fill.x + fill.width <= canvas.width &&
    fill.y + fill.height <= canvas.height
  ));
});

test("QR encoder rejects payloads larger than the fixed version supports", async () => {
  const canvas = { getContext: () => ({ fillRect() {} }) };
  await assert.rejects(
    globalThis.QRCode.toCanvas(canvas, "a".repeat(107)),
    RangeError
  );
});
