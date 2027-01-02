import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaceBoots } from "@superset/db/schema";
import { APIError } from "@vercel/sandbox";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../test/stub";
import { withDeadline } from "../automation/cloudDispatch";
import { classifyWakeFailure } from "./wake-readiness";

const scope = {
	cloudWorkspaceId: "ws",
	organizationId: "org",
	caller: "automation.dispatch",
	bootId: "latest",
};
const startup = new APIError(new Response(null, { status: 500 }), {
	message: "Status code 500 is not ok: Sandbox failed to become ready.",
});

describe("wake readiness", () => {
	const pg = new PGlite();
	const local = drizzle({
		client: pg,
		casing: "snake_case",
		schema: { cloudWorkspaceBoots },
	});
	const boots = local.query.cloudWorkspaceBoots;
	let alerts: number;
	afterAll(() => pg.close());
	beforeAll(async () => {
		await pg.exec(
			"create table cloud_workspace_boots(id text,cloud_workspace_id text,started_at timestamptz, stopped_at timestamptz, origin text,vercel_session_id text, end_reason text default 'released')",
		);
	});
	beforeEach(async () => {
		alerts = 0;
		await pg.exec(`truncate cloud_workspace_boots;
			insert into cloud_workspace_boots values
				('latest','ws',now(),now(),'wake',null),
				('second','ws',now()-interval '5 minutes',now(),'wake',null),
				('first','ws',now()-interval '10 minutes',now(),'wake',null)`);
	});
	stub(db.query.cloudWorkspaceBoots, { findMany: boots.findMany.bind(boots) });
	stub(Sentry, {
		captureMessage: () => {
			alerts++;
			return "";
		},
	});
	test("a successful attach resets the streak", async () => {
		await pg.exec(
			"update cloud_workspace_boots set vercel_session_id='session' where id='second'",
		);
		expect(await classifyWakeFailure(scope, startup)).toMatchObject({
			retryable: true,
		});
		expect(alerts).toBe(0);
	});
	test("the threshold and later failures both alert and suppress retries", async () => {
		expect(await classifyWakeFailure(scope, startup)).toMatchObject({
			retryable: false,
		});
		await pg.exec(
			"insert into cloud_workspace_boots values ('earlier','ws',now()-interval '1 hour',now(),'wake',null)",
		);
		expect(await classifyWakeFailure(scope, startup)).toMatchObject({
			retryable: false,
		});
		expect(alerts).toBe(2);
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

	test("failed session lookup leaves a wake without a release record", async () => {
		await pg.exec(
			"update cloud_workspace_boots set stopped_at=null,end_reason=null where id='latest'",
		);
		expect(await classifyWakeFailure(scope, startup)).toMatchObject({
			retryable: false,
		});
		expect(alerts).toBe(1);
	});
	test.each([
		"archived",
		"user",
	])("a current boot stopped as %s does not count", async (reason) => {
		await pg.query(
			"update cloud_workspace_boots set end_reason=$1 where id='latest'",
			[reason],
		);
		expect(await classifyWakeFailure(scope, startup)).toMatchObject({
			retryable: true,
		});
		expect(alerts).toBe(0);
	});
	test.each([
		"end_reason='archived'",
		"cloud_workspace_id='another'",
		"started_at=now()-interval '25 hours'",
	])("excludes a boot with %s", async (change) => {
		await pg.exec(
			`update cloud_workspace_boots set ${change} where id='first'`,
		);
		expect(await classifyWakeFailure(scope, startup)).toMatchObject({
			retryable: true,
		});
		expect(alerts).toBe(0);
	});
	test("a dispatch deadline ignores a pending wake and respects prior failures", async () => {
		await pg.exec(
			"insert into cloud_workspace_boots values ('pending','ws',now(),null,'wake',null,null)",
		);
		const timeout = () =>
			withDeadline(new Promise<never>(() => {}), 1, scope.cloudWorkspaceId);
		await expect(timeout()).rejects.toMatchObject({
			code: "cloud_not_ready",
			retryable: false,
		});
		await pg.exec("delete from cloud_workspace_boots where id='first'");
		await expect(timeout()).rejects.toMatchObject({ retryable: true });
	});
	test("other 500s do not trigger recovery", async () => {
		const error = new APIError(new Response(null, { status: 500 }), {
			message: "provider unavailable",
		});
		expect(await classifyWakeFailure(scope, error)).toBe(error);
		expect(alerts).toBe(0);
	});
});
