import { expect, test } from "bun:test";
import { ticketAllows } from "./sessionTicketScope";

test("a write ticket reads and writes; only a delete ticket deletes, and it does nothing else", () => {
	expect(ticketAllows("write", "read")).toBe(true);
	expect(ticketAllows("write", "write")).toBe(true);
	expect(ticketAllows("write", "delete")).toBe(false);
	expect(ticketAllows("read", "write")).toBe(false);
	expect(ticketAllows("delete", "delete")).toBe(true);
	expect(ticketAllows("delete", "read")).toBe(false);
	expect(ticketAllows("delete", "write")).toBe(false);
});
