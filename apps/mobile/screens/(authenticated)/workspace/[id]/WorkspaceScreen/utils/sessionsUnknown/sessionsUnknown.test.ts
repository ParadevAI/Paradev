import { expect, test } from "bun:test";
import { sessionsUnknown } from "./sessionsUnknown";

const known = { listed: true, cloud: true, resolving: false, hostKnown: true };

test("a cloud box with no host yet is unknown, even when its empty list reads as ready", () => {
	expect(sessionsUnknown({ ...known, hostKnown: false })).toBe(true);
});

test("a cloud box that listed its sessions is known", () => {
	expect(sessionsUnknown(known)).toBe(false);
});

test("a workspace not yet known to be cloud is unknown while it resolves", () => {
	expect(sessionsUnknown({ ...known, cloud: false, resolving: true })).toBe(
		true,
	);
});

test("a workspace that has not listed its sessions is unknown", () => {
	expect(sessionsUnknown({ ...known, cloud: false, listed: false })).toBe(true);
});
