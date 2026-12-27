import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { createSessionJwtCache } from "./session-jwt";

function jwtExpiringAt(expiresAtMs: number, id: string): string {
	const encode = (value: object) =>
		btoa(JSON.stringify(value)).replace(/=+$/, "");
	return `${encode({ alg: "RS256" })}.${encode({ exp: expiresAtMs / 1000, id })}.sig`;
}

afterEach(() => mock.restore());

test("a mint that lands after the session changed is not read by the new session", async () => {
	const minted = new Map<
		string,
		ReturnType<typeof Promise.withResolvers<string>>
	>();
	const cache = createSessionJwtCache({
		mint: (sessionToken) => {
			const pending = Promise.withResolvers<string>();
			minted.set(sessionToken, pending);
			return pending.promise;
		},
	});

	const forA = cache.get("session-a");
	const forB = cache.get("session-b");
	minted.get("session-b")?.resolve("jwt-b");
	await forB;
	minted.get("session-a")?.resolve("jwt-a");

	expect(await forA).toBe("jwt-a");
	expect(cache.peek("session-b")).toBe("jwt-b");
	expect(cache.peek("session-a")).toBeNull();
	expect(cache.peek(null)).toBeNull();
});

test("a mint that lands after sign-out leaves nothing cached", async () => {
	const pending = Promise.withResolvers<string>();
	const cache = createSessionJwtCache({ mint: () => pending.promise });

	const late = cache.get("session-a");
	cache.clear();
	pending.resolve("jwt-a");
	await late;

	expect(cache.peek("session-a")).toBeNull();
});

test("a fresh token is reused, and one near expiry or a forced refresh mints again", async () => {
	let now = 1_000_000_000;
	spyOn(Date, "now").mockImplementation(() => now);
	let count = 0;
	const cache = createSessionJwtCache({
		mint: async () => jwtExpiringAt(now + 3_600_000, String(++count)),
	});

	const first = await cache.get("session");
	expect(await cache.get("session")).toBe(first);
	expect(count).toBe(1);

	await cache.get("session", { forceRefresh: true });
	expect(count).toBe(2);

	now += 3_600_000 - 30_000;
	expect(cache.isFresh("session")).toBe(false);
	expect(cache.isExpired("session")).toBe(false);
	await cache.get("session");
	expect(count).toBe(3);
});

test("concurrent callers of one session share one mint", async () => {
	const mint = mock(async () => "jwt");
	const cache = createSessionJwtCache({ mint });

	expect(await Promise.all([cache.get("s"), cache.get("s")])).toEqual([
		"jwt",
		"jwt",
	]);
	expect(mint).toHaveBeenCalledTimes(1);
});

test("a failed mint is not repeated until its retry delay passes, but another session mints at once", async () => {
	let now = 1_000_000;
	spyOn(Date, "now").mockImplementation(() => now);
	const mint = mock(async (sessionToken: string) => {
		if (sessionToken === "rejected") throw new Error("refused");
		return "jwt";
	});
	const cache = createSessionJwtCache({ mint, retryBaseMs: 5_000 });

	await expect(cache.get("rejected")).rejects.toThrow("refused");
	await expect(cache.get("rejected")).rejects.toThrow("refused");
	expect(mint).toHaveBeenCalledTimes(1);
	expect(await cache.get("accepted")).toBe("jwt");

	now += 5_000;
	await expect(cache.get("rejected")).rejects.toThrow("refused");
	expect(mint).toHaveBeenCalledTimes(3);
});

test("a stored token belongs to the session it was stored for", () => {
	const cache = createSessionJwtCache({ mint: async () => "minted" });

	cache.store("session-a", "jwt-a");

	expect(cache.peek("session-a")).toBe("jwt-a");
	expect(cache.peek("session-b")).toBeNull();
});
