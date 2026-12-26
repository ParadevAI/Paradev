import { describe, expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import {
	enforceHostBudget,
	limitPublish,
	resolvePublishHostId,
} from "./publish-host";
import { cloudWorkspaceHostId, MAX_HOSTS_PER_USER } from "./schema";

const LAPTOP = "a".repeat(32);
const BOX = "11111111-1111-4111-8111-111111111111";

describe("resolvePublishHostId", () => {
	test("pins a box to its own workspace, whatever host id it sends", () => {
		expect(resolvePublishHostId({ workspaceId: BOX }, LAPTOP)).toBe(
			cloudWorkspaceHostId(BOX),
		);
	});

	test("keeps a signed-in client's own host id", () => {
		expect(resolvePublishHostId(null, LAPTOP)).toBe(LAPTOP);
	});

	test("refuses a cloud workspace host id from a signed-in client", () => {
		expect(() => resolvePublishHostId(null, cloudWorkspaceHostId(BOX))).toThrow(
			"reserved for cloud workspaces",
		);
	});
});

describe("limitPublish", () => {
	test("caps a user across all hosts, so new host ids do not add room", async () => {
		const counts = new Map<string, number>();
		const limiter = (cap: number) => async (key: string) => {
			const used = (counts.get(key) ?? 0) + 1;
			counts.set(key, used);
			if (used > cap) throw new Error(`limited ${key}`);
		};
		const limiters = { perHost: limiter(2), perUser: limiter(4) };

		await limitPublish(limiters, "u", "h1");
		await limitPublish(limiters, "u", "h1");
		await expect(limitPublish(limiters, "u", "h1")).rejects.toThrow(
			"limited u:h1",
		);
		await limitPublish(limiters, "u", "h2");
		await limitPublish(limiters, "u", "h3");
		await expect(limitPublish(limiters, "u", "h4")).rejects.toThrow(
			"limited u",
		);
		await limitPublish(limiters, "other", "h1");
	});
});

describe("enforceHostBudget", () => {
	async function setup(hostIds: string[]) {
		const pg = new PGlite();
		await pg.exec(`
			CREATE TABLE public_profiles (user_id text);
			CREATE TABLE leaderboard_daily (user_id text, host_id text);
			CREATE TABLE leaderboard_daily_factory (user_id text, host_id text);
			INSERT INTO public_profiles VALUES ('u');
		`);
		for (const hostId of hostIds) {
			await pg.query("INSERT INTO leaderboard_daily VALUES ('u', $1)", [
				hostId,
			]);
		}
		await pg.query("INSERT INTO leaderboard_daily VALUES ('v', 'x')");
		return drizzle({ client: pg }) as never;
	}

	const machines = Array.from(
		{ length: MAX_HOSTS_PER_USER },
		(_, i) => `m${i}`,
	);

	test("refuses a new machine once the budget is used", async () => {
		const tx = await setup(machines);
		await expect(enforceHostBudget(tx, "u", "new")).rejects.toThrow(
			"Too many machines",
		);
		await enforceHostBudget(tx, "u", "m0");
	});

	test("does not count cloud workspace hosts, even when the workspace is gone", async () => {
		const tx = await setup([
			...machines.slice(1),
			cloudWorkspaceHostId(BOX),
			cloudWorkspaceHostId("deleted-workspace"),
		]);
		await enforceHostBudget(tx, "u", "new");
	});
});
