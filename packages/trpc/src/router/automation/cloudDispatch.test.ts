import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";
import { userError } from "../../i18n-error";
import * as plan from "../../lib/billing/plan";
import * as meter from "../cloud-workspace/meter";
import * as transition from "../cloud-workspace/transition";
import * as wake from "../cloud-workspace/wake";
import { reachablePin, sandboxAnswer, withDeadline } from "./cloudDispatch";
import { HostTimeoutError } from "./relay-client";
import { classifyDispatchError } from "./run";

describe("a pinned workspace stuck in provisioning", () => {
	const failed: unknown[] = [];
	stub(db.query.cloudWorkspaces, {
		findFirst: async () => ({
			id: "ws_1",
			organizationId: "org_1",
			status: "provisioning",
			createdAt: new Date(Date.now() - 11 * 60_000),
		}),
	});
	stub(transition, {
		failCloudWorkspace: async (args: unknown) => {
			failed.push(args);
		},
	});

	test("fails it as create_failed through failCloudWorkspace", async () => {
		expect(await reachablePin("ws_1")).toBeNull();
		expect(failed).toEqual([
			{
				scope: { cloudWorkspaceId: "ws_1", organizationId: "org_1" },
				from: ["provisioning"],
				reason: "create_failed",
				error: expect.any(Error),
			},
		]);
	});
});

describe("an asleep pin in an org with no cloud usage left", () => {
	const woken: unknown[] = [];
	stub(db.query.cloudWorkspaces, {
		findFirst: async () => ({
			id: "ws_1",
			organizationId: "org_1",
			status: "asleep",
			machineSize: null,
		}),
	});
	stub(plan, { resolveMachineSize: async () => ({ vcpus: 4 }) });
	stub(meter, {
		assertMayBoot: async () => {
			throw userError({
				code: "FORBIDDEN",
				message: "Cloud usage is used up for this period.",
				i18nKey: "serverError.cloudWorkspace.usageLimitReached",
				params: { next: "buy" },
			});
		},
	});
	stub(wake, {
		wakeCloudWorkspace: async (row: unknown) => {
			woken.push(row);
			return { hostTarget: "https://box" };
		},
	});

	test("fails the run as cloud_usage_limit_reached without waking the box", async () => {
		const failure = await reachablePin("ws_1").catch((err) => err);

		expect(classifyDispatchError(failure)).toBe("cloud_usage_limit_reached");
		expect(woken).toEqual([]);
	});
});

describe("an awake pin whose wakes are held", () => {
	const failed: unknown[] = [];
	stub(db.query.cloudWorkspaces, {
		findFirst: async () => ({
			id: "ws_1",
			organizationId: "org_1",
			status: "awake",
			wakeHeldUntil: new Date(Date.now() + 60_000),
		}),
	});
	stub(wake, {
		markSandboxUnavailable: async (row: unknown) => {
			failed.push(row);
		},
	});
	stub(transition, {
		failCloudWorkspace: async (args: unknown) => {
			failed.push(args);
		},
	});

	test("refuses the run with the hold and marks nothing failed", async () => {
		const refusal = await reachablePin("ws_1").catch((err) => err);

		expect(refusal).toBeInstanceOf(wake.WakeHeldError);
		expect(failed).toEqual([]);
	});
});

describe("a sandbox that does not answer", () => {
	test("is reported as a cloud workspace that was not ready", async () => {
		const failure = await sandboxAnswer(
			Promise.reject(new HostTimeoutError("agents.run", 25_000)),
		).catch((err) => err);

		expect(classifyDispatchError(failure)).toBe("cloud_not_ready");
		expect(failure.message).toBe("agents.run: no response within 25s");
		expect(failure.retryable).toBe(false);
	});
});

describe("a cloud workspace that is not ready before the agent is sent", () => {
	test("past the deadline, fails retryably", async () => {
		const failure = await withDeadline(new Promise<never>(() => {}), 1).catch(
			(err) => err,
		);

		expect(classifyDispatchError(failure)).toBe("cloud_not_ready");
		expect(failure.retryable).toBe(true);
	});
});

describe("a pinned workspace still provisioning", () => {
	stub(db.query.cloudWorkspaces, {
		findFirst: async () => ({
			id: "ws_1",
			organizationId: "org_1",
			status: "provisioning",
			createdAt: new Date(),
		}),
	});

	test("fails retryably as cloud_not_ready", async () => {
		const failure = await reachablePin("ws_1").catch((err) => err);

		expect(classifyDispatchError(failure)).toBe("cloud_not_ready");
		expect(failure.retryable).toBe(true);
	});
});
