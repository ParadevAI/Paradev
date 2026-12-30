import { expect, test } from "bun:test";
import { targetsAnswer } from "./targetsAnswer";

const ONLINE = { isOnline: true };
const OFFLINE = { isOnline: false };
const FAILED = { isPending: false, isLoadingError: true };
const PENDING = { isPending: true, isLoadingError: false };

test("a project list that failed is not a place without projects", () => {
	const known = { placesKnown: true, presencePending: false };
	expect(targetsAnswer({ ...known, place: ONLINE, list: FAILED })).toBe(
		"failed",
	);
	expect(targetsAnswer({ ...known, place: ONLINE, list: PENDING })).toBe(
		"loading",
	);
	expect(targetsAnswer({ ...known, place: OFFLINE, list: PENDING })).toBe(
		"answered",
	);
});

test("projects are loading until the place itself is known", () => {
	expect(
		targetsAnswer({
			placesKnown: false,
			presencePending: false,
			place: null,
			list: FAILED,
		}),
	).toBe("loading");
	expect(
		targetsAnswer({
			placesKnown: true,
			presencePending: true,
			place: OFFLINE,
			list: PENDING,
		}),
	).toBe("loading");
});
