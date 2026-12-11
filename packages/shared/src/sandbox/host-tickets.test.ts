import { expect, test } from "bun:test";
import { createHostTickets } from "./host-tickets";

const GATE_URL = "https://ws-1-4879.gate.example";

test("a held gate URL never falls back to the user's JWT, before or after its ticket", async () => {
	const tickets = createHostTickets();
	const created = Promise.withResolvers<void>();
	tickets.hold(GATE_URL, created.promise);
	expect(tickets.usesJwt(GATE_URL)).toBe(false);
	expect(tickets.get(GATE_URL)).toBeNull();

	tickets.set(GATE_URL, "ticket");
	await tickets.held(GATE_URL);
	expect(tickets.get(GATE_URL)).toBe("ticket");

	tickets.remove(GATE_URL);
	expect(tickets.usesJwt(GATE_URL)).toBe(false);
	expect(tickets.usesJwt("https://relay.example/hosts/key")).toBe(true);
});

test("a failed hold rejects its waiters and ends the hold", async () => {
	const tickets = createHostTickets();
	tickets.hold(GATE_URL, Promise.reject(new Error("refused")));
	await expect(tickets.held(GATE_URL)).rejects.toThrow("refused");
	expect(tickets.hasOrAwaits(GATE_URL)).toBe(false);
});

test("a URL already held or ticketed is not held again", () => {
	const tickets = createHostTickets();
	let asked = 0;
	const address = () => {
		asked += 1;
		return new Promise<void>(() => {});
	};
	tickets.holdUnlessKnown(GATE_URL, address);
	tickets.holdUnlessKnown(GATE_URL, address);
	expect(asked).toBe(1);
});
