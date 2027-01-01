import { beforeEach, describe, expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { APIError } from "@vercel/sandbox";
import { stub } from "../../../test/stub";
import { classifyWakeFailure } from "./wake-readiness";

const scope = {
	cloudWorkspaceId: "ws",
	organizationId: "org",
	caller: "automation.dispatch",
	bootId: "latest",
};
const failed = {
	id: "latest",
	origin: "wake",
	vercelSessionId: null,
	endReason: "released",
};
const startup = new APIError(new Response(null, { status: 500 }), {
	message: "Status code 500 is not ok: Sandbox failed to become ready.",
});

describe("wake readiness", () => {
	let boots: unknown[];
	let alerts: number;
	beforeEach(() => {
		boots = [failed, { ...failed, id: "second" }, { ...failed, id: "first" }];
		alerts = 0;
	});
	stub(db.query.cloudWorkspaceBoots, { findMany: async () => boots });
	stub(Sentry, {
		captureMessage: () => {
			alerts++;
			return "";
		},
	});
	test("a successful attach resets the streak", async () => {
		boots.splice(1, 0, { ...failed, vercelSessionId: "session" });
		expect(await classifyWakeFailure(scope, startup)).toMatchObject({
			retryable: true,
		});
		expect(alerts).toBe(0);
	});
	test("the third consecutive release alerts once and suppresses further retries", async () => {
		expect(await classifyWakeFailure(scope, startup)).toMatchObject({
			retryable: false,
		});
		boots.push({ ...failed, id: "earlier" });
		expect(await classifyWakeFailure(scope, startup)).toMatchObject({
			retryable: false,
		});
		expect(alerts).toBe(1);
	});
	test("an interactive wake keeps the original provider error", async () => {
		const gone = new APIError(new Response(null, { status: 410 }), {
			message:
				"Status code 410 is not ok: Sandbox has failed due to an internal error and is no longer available",
		});
		expect(
			await classifyWakeFailure(
				{ ...scope, caller: "cloudWorkspace.access" },
				gone,
			),
		).toBe(gone);
		expect(alerts).toBe(1);
	});
	test("an unmetered wake can retry without a boot record", async () => {
		expect(
			await classifyWakeFailure({ ...scope, bootId: null }, startup),
		).toMatchObject({ retryable: true });
		expect(alerts).toBe(0);
	});

	test("other 500s do not trigger recovery", async () => {
		const error = new APIError(new Response(null, { status: 500 }), {
			message: "provider unavailable",
		});
		expect(await classifyWakeFailure(scope, error)).toBe(error);
		expect(alerts).toBe(0);
	});
});
