import { expect, test } from "bun:test";
import { ticketAllows } from "./sessionTicketScope";

test("a read ticket reaches the head and the event stream, and nothing else", () => {
	expect(ticketAllows("read", "head")).toBe(true);
	expect(ticketAllows("read", "events")).toBe(true);
	expect(ticketAllows("read", "transcript")).toBe(false);
	expect(ticketAllows("read", "append")).toBe(false);
	expect(ticketAllows("read", "inbox")).toBe(false);
	expect(ticketAllows("read", "delete")).toBe(false);
});

test("a debug ticket reads the event stream and history, and writes nothing", () => {
	expect(ticketAllows("debug", "head")).toBe(true);
	expect(ticketAllows("debug", "events")).toBe(true);
	expect(ticketAllows("debug", "transcript")).toBe(false);
	expect(ticketAllows("debug", "append")).toBe(false);
	expect(ticketAllows("debug", "inbox")).toBe(false);
	expect(ticketAllows("debug", "delete")).toBe(false);
});

test("an agent session ticket reads its events, and writes nothing", () => {
	expect(ticketAllows("agent", "events")).toBe(true);
	expect(ticketAllows("agent", "head")).toBe(true);
	expect(ticketAllows("agent", "append")).toBe(false);
	expect(ticketAllows("agent", "delete")).toBe(false);
});

test("a write ticket reads and writes; only a delete ticket deletes, and it does nothing else", () => {
	for (const access of [
		"head",
		"events",
		"transcript",
		"append",
		"inbox",
	] as const)
		expect(ticketAllows("write", access)).toBe(true);
	expect(ticketAllows("write", "delete")).toBe(false);
	expect(ticketAllows("delete", "delete")).toBe(true);
	for (const access of [
		"head",
		"events",
		"transcript",
		"append",
		"inbox",
	] as const)
		expect(ticketAllows("delete", access)).toBe(false);
});
