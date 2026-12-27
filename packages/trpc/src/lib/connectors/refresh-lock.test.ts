import { describe, expect, test } from "bun:test";
import { type RefreshLock, redisRefreshLock } from "./refresh-lock";

const timing = { ttlMs: 1_000, renewEveryMs: 5, callTimeoutMs: 20 };

function fakeRedis(options: { setHangs?: boolean; setDelayMs?: number } = {}) {
	const store = new Map<string, string>();
	const renewals: string[] = [];
	const redis = {
		set: async (key: string, value: string) => {
			if (options.setHangs) return new Promise<never>(() => {});
			if (options.setDelayMs)
				await new Promise((resolve) => setTimeout(resolve, options.setDelayMs));
			if (store.has(key)) return null;
			store.set(key, value);
			return "OK" as const;
		},
		eval: (script: string, keys: string[], args: string[]) => {
			const key = keys[0] ?? "";
			if (store.get(key) !== args[0]) return Promise.resolve(0);
			if (script.includes("pexpire")) renewals.push(key);
			else store.delete(key);
			return Promise.resolve(1);
		},
	};
	return { redis: redis as never, store, renewals };
}

async function take(lock: RefreshLock, connectionId: string) {
	const release = await lock.acquire(connectionId);
	if (typeof release !== "function")
		throw new Error(`lock not taken: ${release}`);
	return release;
}

describe("redisRefreshLock", () => {
	test("a second caller does not get the lock until the holder releases", async () => {
		const { redis } = fakeRedis();
		const lock = redisRefreshLock(redis, timing);

		const release = await take(lock, "c1");
		expect(await lock.acquire("c1")).toBeNull();

		release();
		await Promise.resolve();
		expect(typeof (await lock.acquire("c1"))).toBe("function");
	});

	test("the holder renews the lock while it works and stops on release", async () => {
		const { redis, renewals } = fakeRedis();
		const release = await take(redisRefreshLock(redis, timing), "c1");

		await new Promise((resolve) => setTimeout(resolve, 30));
		release();
		const renewed = renewals.length;
		expect(renewed).toBeGreaterThan(0);

		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(renewals.length).toBe(renewed);
	});

	test("a Redis call that hangs answers unavailable, not taken", async () => {
		const { redis } = fakeRedis({ setHangs: true });
		expect(await redisRefreshLock(redis, timing).acquire("c1")).toMatchObject({
			unavailable: true,
		});
	});

	describe("a SET that lands after the timeout", () => {
		const lateSet = async () => {
			const { redis, store } = fakeRedis({
				setDelayMs: timing.callTimeoutMs * 2,
			});
			const answer = await redisRefreshLock(redis, timing).acquire("c1");
			if (!answer || !("unavailable" in answer))
				throw new Error("expected an unavailable lock");
			return { answer, store };
		};
		const settled = () =>
			new Promise((resolve) => setTimeout(resolve, timing.callTimeoutMs * 3));

		test("holds the key until the caller releases it", async () => {
			const { answer, store } = await lateSet();
			await settled();
			expect(store.size).toBe(1);

			answer.release();
			await settled();
			expect(store.size).toBe(0);
		});

		test("is removed when the caller released before it landed", async () => {
			const { answer, store } = await lateSet();
			answer.release();
			await settled();
			expect(store.size).toBe(0);
		});
	});
});
