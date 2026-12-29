import { beforeEach, describe, expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { stub } from "../../../test/stub";
import { controlSink } from "../../lib/control-log";
import { admitBurst, isBurstRefusal } from "./burst-limit";

const SCOPE = { cloudWorkspaceId: "ws_1", organizationId: "org_1" };

describe("admitBurst", () => {
	const events: Array<[string, Record<string, unknown>]> = [];
	const sleeps: number[] = [];
	const reported: unknown[] = [];
	let now = 0;
	const clock = {
		now: () => now,
		sleep: async (ms: number) => {
			sleeps.push(ms);
			now += ms;
		},
	};
	const record = (event: string, fields: Record<string, unknown>) =>
		void events.push([event, fields]);
	stub(controlSink, { info: record, warn: record });
	stub(Sentry, {
		captureException: (error: unknown) => {
			reported.push(error);
			return "";
		},
	});
	beforeEach(() => {
		events.length = 0;
		sleeps.length = 0;
		reported.length = 0;
		now = 0;
	});
	const answers = (...fitsInMs: number[]) => {
		const asked: Array<[string, number]> = [];
		return {
			asked,
			take: async (organizationId: string, vcpus: number) => {
				asked.push([organizationId, vcpus]);
				now += 25;
				return { fitsInMs: fitsInMs.shift() ?? 0, vcpusPerMinute: 950 };
			},
		};
	};

	test("a boot that fits is not held and logs nothing, however long the limiter took to answer", async () => {
		const { take, asked } = answers(0);
		const held = await admitBurst(SCOPE, 8, {
			waitMs: 15_000,
			pastWait: "refuse",
			take,
			clock,
		});
		expect(held).toBe(false);
		expect(asked).toEqual([["org_1", 8]]);
		expect(sleeps).toEqual([]);
		expect(events).toEqual([]);
	});

	test("a boot over the budget waits as long as it was told, then is admitted", async () => {
		const { take } = answers(3_000, 1_000, 0);
		const held = await admitBurst(SCOPE, 8, {
			waitMs: 15_000,
			pastWait: "refuse",
			take,
			clock,
		});
		expect(held).toBe(true);
		expect(sleeps.map((ms) => Math.floor(ms / 1000))).toEqual([3, 1]);
		expect(events.map(([event]) => event)).toEqual(["boot.paced"]);
	});

	test("a wake that cannot fit inside its wait is refused at once with a 429", async () => {
		const { take } = answers(20_000);
		const refusal = await admitBurst(SCOPE, 8, {
			waitMs: 15_000,
			pastWait: "refuse",
			take,
			clock,
		}).catch((error) => error);
		expect(refusal).toMatchObject({ code: "TOO_MANY_REQUESTS" });
		expect(isBurstRefusal(refusal)).toBe(true);
		expect(sleeps).toEqual([]);
		expect(events).toEqual([
			[
				"boot.refused",
				expect.objectContaining({
					refusal: "burstLimit",
					"box.vcpus": 8,
					"pace.vcpus_per_minute": 950,
				}),
			],
		]);
	});

	test("a wait that ends past the budget once its jitter is added is refused, not slept", async () => {
		const { take } = answers(15_000);
		const refusal = await admitBurst(SCOPE, 8, {
			waitMs: 15_000,
			pastWait: "refuse",
			take,
			clock,
		}).catch((error) => error);
		expect(isBurstRefusal(refusal)).toBe(true);
		expect(sleeps).toEqual([]);
	});

	test("a create that cannot fit waits out its budget, then goes ahead", async () => {
		const { take } = answers(60_000);
		await admitBurst(SCOPE, 8, {
			waitMs: 30_000,
			pastWait: "proceed",
			take,
			clock,
		});
		expect(sleeps).toEqual([30_000]);
		expect(events).toEqual([
			["boot.paced", expect.objectContaining({ "pace.overrun": true })],
		]);
	});

	test("a limiter that fails lets the boot through and reports the error", async () => {
		const down = new Error("redis is down");
		await admitBurst(SCOPE, 8, {
			waitMs: 15_000,
			pastWait: "refuse",
			take: async () => {
				throw down;
			},
			clock,
		});
		expect(reported).toEqual([down]);
		expect(sleeps).toEqual([]);
	});

	test("no limiter configured admits every boot", async () => {
		await admitBurst(SCOPE, 8, {
			waitMs: 15_000,
			pastWait: "refuse",
			take: null,
			clock,
		});
		expect(sleeps).toEqual([]);
	});
});
