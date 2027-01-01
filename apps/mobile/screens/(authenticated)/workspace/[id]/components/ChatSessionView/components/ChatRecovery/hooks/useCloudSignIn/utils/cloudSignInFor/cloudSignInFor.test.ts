import { expect, test } from "bun:test";
import { cloudSignInFor } from "./cloudSignInFor";

const FAILED_AT = Date.UTC(2030, 0, 15, 14);
const mine = {
	userId: "me",
	creator: { userId: "me", name: "Maya" },
	credential: undefined,
	failedAtMs: FAILED_AT,
};
const saved = (at: number, provider: string | null = null) => ({
	provider,
	updatedAt: new Date(at),
});

test("only the creator can sign the agent in", () => {
	expect(cloudSignInFor(mine)).toEqual({ by: "viewer", state: "needed" });
	expect(cloudSignInFor({ ...mine, userId: "guest" })).toEqual({
		by: "creator",
		name: "Maya",
	});
	expect(
		cloudSignInFor({ ...mine, creator: { userId: null, name: null } }),
	).toEqual({ by: "creator", name: null });
});

test("a sign-in saved after the failure needs only a restart of the agent", () => {
	expect(cloudSignInFor({ ...mine, credential: saved(FAILED_AT - 1) })).toEqual(
		{ by: "viewer", state: "needed" },
	);
	expect(cloudSignInFor({ ...mine, credential: saved(FAILED_AT + 1) })).toEqual(
		{ by: "viewer", state: "renewed" },
	);
});

test("a manual sign-in is not reported as renewed", () => {
	expect(
		cloudSignInFor({ ...mine, credential: saved(FAILED_AT + 1, "manual") }),
	).toEqual({ by: "viewer", state: "manual" });
});
