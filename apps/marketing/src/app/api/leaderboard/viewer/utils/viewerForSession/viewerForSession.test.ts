import { describe, expect, mock, test } from "bun:test";
import type { ViewerProfile } from "@superset/trpc/leaderboard-types";
import { viewerForSession } from "./viewerForSession";

const profile: ViewerProfile = {
	handle: "ada",
	name: "Ada",
	tier: 3,
	axes: { width: 1, depth: 1, output: 1, sustain: 1, cost: 1 },
};

describe("viewerForSession", () => {
	test("returns the profile of a signed-in user", async () => {
		const lookup = mock(async () => profile);
		expect(await viewerForSession({ user: { id: "u1" } }, lookup)).toBe(
			profile,
		);
		expect(lookup).toHaveBeenCalledWith("u1");
	});

	test("returns null without a session", async () => {
		const lookup = mock(async () => profile);
		expect(await viewerForSession(null, lookup)).toBeNull();
		expect(lookup).not.toHaveBeenCalled();
	});

	test("returns null for an account pending deletion", async () => {
		const lookup = mock(async () => profile);
		const session = { user: { id: "u1", deletionRequestedAt: new Date() } };
		expect(await viewerForSession(session, lookup)).toBeNull();
		expect(lookup).not.toHaveBeenCalled();
	});
});
