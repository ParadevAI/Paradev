import { describe, expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import { userError } from "../../i18n-error";
import * as plan from "../../lib/billing/plan";
import * as featureFlags from "../../lib/feature-flags";
import * as realtime from "../../lib/realtime";
import * as sandbox from "../../lib/sandbox";
import * as environmentBuild from "../../lib/sandbox/environment-build";
import * as failedMoves from "../chat-move/utils/failChatMovesTo";
import * as chatMoves from "../chat-move/utils/queueChatMove";
import * as meter from "./meter";
import { provisionCloudWorkspace } from "./provision";

const logged: unknown[] = [];
const boxCalls: string[] = [];
const captured: unknown[] = [];
let claimError: unknown;
let template: string | null = null;
const forks: string[] = [];
const forkSizes: Array<number | undefined> = [];
let forkError: Error | null = null;
const imageEnvironment = {
	region: "sfo1",
	sourceKind: "image",
	version: 1,
};
let environment = imageEnvironment;
stub(environmentBuild, { newWorkspaceTemplate: async () => template });
stub(db.query.environments, { findFirst: async () => environment });
const claimedRows: Array<{ workspaceDrive?: string | null }> = [];
stub(featureFlags, { organizationFlagEnabled: async () => false });
stub(plan, { organizationWorkspaceDriveBytes: async () => 50 * 1024 ** 3 });
let workspaceDrive: string | null = null;
stub(db.query.cloudWorkspaces, {
	findFirst: async () => ({
		id: "ws_1",
		organizationId: "org_1",
		status: "provisioning",
		providerSandboxId: "ws-box",
		version: 1,
		...(workspaceDrive ? { workspaceDrive } : {}),
	}),
});
stub(sandbox, {
	buildSandboxClaim: async (args: {
		row: { workspaceDrive?: string | null };
	}) => {
		claimedRows.push(args.row);
		throw claimError;
	},
	deleteSandbox: async (name: string) => {
		boxCalls.push(`delete:${name}`);
	},
	stopSandbox: async (name: string) => {
		boxCalls.push(`stop:${name}`);
		return { sessionId: null };
	},
	forkWorkspaceDrive: async (
		...[from, name, , maxSize]: Parameters<typeof sandbox.forkWorkspaceDrive>
	) => {
		if (forkError) throw forkError;
		forks.push(`${from}->${name}`);
		forkSizes.push(maxSize);
	},
});
stub(realtime, { nudge: () => {} });
const failedInto: unknown[] = [];
stub(failedMoves, {
	failChatMovesTo: async (workspace: unknown) => {
		failedInto.push(workspace);
	},
});
stub(Sentry.logger, {
	warn: (...args: unknown[]) => logged.push(["warn", ...args]),
	error: (...args: unknown[]) => logged.push(["error", ...args]),
});
stub(Sentry, {
	captureException: (...args: unknown[]) => captured.push(args),
});

/** The row update a failure makes; `moved` says whether the row was still in a `from` status. */
function rowUpdate(
	moved: boolean,
	sets: unknown[] = [],
	wheres: unknown[][] = [],
) {
	return {
		update: () => ({
			set: (values: unknown) => {
				sets.push(values);
				return {
					where: (where: SQL) => ({
						returning: async () => {
							wheres.push(new PgDialect().sqlToQuery(where).params);
							return moved ? [{ id: "ws_1" }] : [];
						},
					}),
				};
			},
		}),
	};
}

describe("a provision by the environment's version", () => {
	const sets: unknown[] = [];
	stub(db, rowUpdate(true, sets));

	test("a version-2 environment with a template gets a drive and records version 2; a version-1 environment gets none", async () => {
		claimError = new Error("stop after the claim");
		environment = { ...imageEnvironment, version: 2 };
		template = "tpl-1";
		await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" });
		expect(sets[0]).toEqual({
			workspaceDrive: "drive-ws-box",
			version: 2,
		});
		expect(forks).toEqual(["tpl-1->drive-ws-box"]);
		expect(claimedRows.at(-1)?.workspaceDrive).toBe("drive-ws-box");
		sets.length = 0;
		environment = imageEnvironment;
		await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" });
		expect(sets).not.toContainEqual({ workspaceDrive: "drive-ws-box" });
		expect(claimedRows.at(-1)?.workspaceDrive).toBeUndefined();
		template = null;
	});

	test("with no template, a version-2 image environment in any region gets an empty drive", async () => {
		claimError = new Error("stop after the claim");
		environment = { ...imageEnvironment, version: 2 };
		forks.length = 0;
		await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" });
		expect(forks).toEqual(["null->drive-ws-box"]);
		expect(claimedRows.at(-1)?.workspaceDrive).toBe("drive-ws-box");
		environment = { region: "iad1", sourceKind: "image", version: 2 };
		await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" });
		expect(claimedRows.at(-1)?.workspaceDrive).toBe("drive-ws-box");
		expect(forks).toHaveLength(2);
		environment = imageEnvironment;
	});

	test("an empty drive gets the organization's plan size; a template fork asks for none", async () => {
		claimError = new Error("stop after the claim");
		environment = { ...imageEnvironment, version: 2 };
		forkSizes.length = 0;
		await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" });
		template = "tpl-1";
		await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" });
		expect(forkSizes).toEqual([50 * 1024 ** 3, undefined]);
		template = null;
		environment = imageEnvironment;
	});

	test("a version-2 fork environment with no template fails the workspace instead of making one without a drive", async () => {
		environment = { region: "sfo1", sourceKind: "fork", version: 2 };
		forks.length = 0;
		sets.length = 0;
		const claims = claimedRows.length;
		expect(await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" })).toBe(
			"failed",
		);
		expect(claimedRows).toHaveLength(claims);
		expect(forks).toEqual([]);
		expect(sets).not.toContainEqual(
			expect.objectContaining({ workspaceDrive: expect.anything() }),
		);
		expect(sets).toContainEqual(
			expect.objectContaining({
				status: "failed",
				failureReason: "create_failed",
			}),
		);
		environment = imageEnvironment;
	});

	test("a rerun of a version-1 row that old code gave a drive forks into that drive and writes nothing", async () => {
		claimError = new Error("stop after the claim");
		environment = { ...imageEnvironment, version: 2 };
		template = "tpl-1";
		workspaceDrive = "drive-old";
		forks.length = 0;
		sets.length = 0;
		await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" });
		expect(forks).toEqual(["tpl-1->drive-old"]);
		expect(claimedRows.at(-1)?.workspaceDrive).toBe("drive-old");
		expect(sets).not.toContainEqual(
			expect.objectContaining({ workspaceDrive: expect.anything() }),
		);
		environment = imageEnvironment;
		forks.length = 0;
		await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" });
		expect(forks).toEqual(["tpl-1->drive-old"]);
		workspaceDrive = null;
		template = null;
	});
});

describe("a provision that Autumn refuses", () => {
	stub(db, rowUpdate(true));

	test("a failed create only stops its box and marks the row failed: the cleanup job deletes it later", async () => {
		boxCalls.length = 0;
		claimError = new Error("boom");
		expect(await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" })).toBe(
			"failed",
		);
		expect(boxCalls).toEqual(["stop:ws-box"]);
	});

	test("fails the workspace with a warning and opens no Sentry issue", async () => {
		logged.length = 0;
		captured.length = 0;
		claimError = userError({
			code: "FORBIDDEN",
			message: "limit reached",
			i18nKey: "serverError.cloudWorkspace.usageLimitReached",
		});
		expect(await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" })).toBe(
			"failed",
		);
		expect(logged).toEqual([
			[
				"warn",
				"workspace.failed",
				{
					"log.source": "control",
					"cloud_workspace.id": "ws_1",
					"organization.id": "org_1",
					"failure.reason": "usage_limit",
				},
			],
		]);
		expect(captured).toEqual([]);
	});
});

describe("a failed provision records why", () => {
	const sets: { failureReason?: string; failedAt?: Date }[] = [];
	stub(db, rowUpdate(true, sets));

	test("from the error: a refusal of either kind, a host that never answered, anything else", async () => {
		for (claimError of [
			userError({
				code: "FORBIDDEN",
				message: "limit reached",
				i18nKey: "serverError.cloudWorkspace.usageLimitReached",
			}),
			userError({
				code: "FORBIDDEN",
				message: "needs a paid plan",
				i18nKey: "serverError.cloudWorkspace.cloudNeedsPaidPlan",
			}),
			new sandbox.SandboxNotReadyError("ws-box", null),
			new Error("create failed"),
		]) {
			await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" });
		}
		expect(
			sets.map((set) => [set.failureReason, set.failedAt instanceof Date]),
		).toEqual([
			["usage_limit", true],
			["needs_paid_plan", true],
			["host_not_ready", true],
			["create_failed", true],
		]);
	});
});

describe("a provision whose row another write already moved", () => {
	const wheres: unknown[][] = [];
	stub(db, rowUpdate(false, [], wheres));

	test("fails the row only while it still names the provision's box, so a wake that moved it keeps its live box", async () => {
		claimError = new Error("create failed");
		await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" });
		expect(wheres.at(-1)).toEqual([
			"ws_1",
			"provisioning",
			"awake",
			"asleep",
			"ws-box",
		]);
	});

	test("writes no workspace.failed and opens no Sentry issue", async () => {
		logged.length = 0;
		captured.length = 0;
		claimError = new Error("create failed");
		expect(await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" })).toBe(
			"failed",
		);
		expect(logged).toEqual([]);
		expect(captured).toEqual([]);
	});
});

describe("a provision whose host answered", () => {
	const authorized: { traceId: string; transactionTraceId?: string }[] = [];
	const created: string[] = [];
	const released: string[] = [];
	const steps: string[] = [];
	const sets: Record<string, unknown>[] = [];
	const at = 1_789_000_000_000;
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: { vcpus: 4 },
			environment: {},
			agentCredentialDigest: "digest",
		}),
		provisionSandbox: async () => {
			created.push("ws-box");
			return {
				providerSandboxId: "ws-box",
				sandboxUrl: "https://box.test",
				hostTarget: "https://box.test",
				expiresAt: null,
				sessionId: "sess_1",
			};
		},
		settleSandbox: async () => {
			steps.push("settle");
			return {
				stamps: [
					{ phase: "boot.start", at },
					{ phase: "host.ready", at: at + 700 },
				],
				answeredAt: at + 750,
			};
		},
	});
	stub(meter, {
		authorizeBoot: async (args: { traceId: string }) => {
			const active = Sentry.getActiveSpan();
			const transaction = active && Sentry.getRootSpan(active);
			authorized.push({
				traceId: args.traceId,
				transactionTraceId: transaction?.spanContext().traceId,
			});
			return { bootId: "boot_1" };
		},
		attachBootSession: async () => {
			steps.push("attach");
		},
		releaseBoot: async (bootId: string, cause: string) => {
			released.push(`${bootId} ${cause}`);
		},
	});
	stub(chatMoves, { queueChatMovesTo: async () => {} });
	stub(db, {
		update: () => ({
			set: (values: Record<string, unknown>) => {
				sets.push(values);
				if (values.status === "awake") steps.push("awake");
				return {
					where: () =>
						Object.assign(Promise.resolve([]), {
							returning: async () => [{ id: "ws_1" }],
						}),
				};
			},
		}),
	});

	test("authorizes the boot with the provision's trace id and stores the box's phases", async () => {
		expect(await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" })).toBe(
			"provisioned",
		);
		expect(steps).toEqual(["attach", "settle", "awake"]);
		expect(authorized[0]?.transactionTraceId).toMatch(/^[0-9a-f]{32}$/);
		expect(authorized[0]?.traceId).toBe(authorized[0]?.transactionTraceId);
		expect(sets.filter((set) => "phases" in set)).toEqual([
			{
				phases: [
					{ name: "boot.start", source: "box", at, ms: 700 },
					{ name: "host.ready", source: "box", at: at + 700, ms: 50 },
				],
			},
		]);
	});

	test("a fork that fails fails the row and makes no box, and the boot authorized beside it is released", async () => {
		environment = { ...imageEnvironment, version: 2 };
		template = "tpl-1";
		forkError = new Error("no template to fork drive-ws-box from");
		created.length = 0;
		expect(await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" })).toBe(
			"failed",
		);
		forkError = null;
		environment = imageEnvironment;
		template = null;
		expect(created).toEqual([]);
		expect(released).toEqual(["boot_1 provision_failed"]);
	});
});

describe("a provision whose row was deleted while the box was made", () => {
	const deleted: string[] = [];
	const stopped: string[] = [];
	let reads = 0;
	stub(db.query.cloudWorkspaces, {
		findFirst: async () => {
			reads += 1;
			return reads === 1
				? {
						id: "ws_1",
						organizationId: "org_1",
						status: "provisioning",
						providerSandboxId: "ws-box",
						version: 1,
					}
				: undefined;
		},
	});
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: { vcpus: 4 },
			environment: {},
			agentCredentialDigest: "digest",
		}),
		provisionSandbox: async () => ({
			providerSandboxId: "ws-box",
			sandboxUrl: "https://box.test",
		}),
		settleSandbox: async () => ({ stamps: [], answeredAt: 0 }),
		deleteSandbox: async (id: string) => {
			deleted.push(id);
		},
		stopSandbox: async (id: string) => {
			stopped.push(id);
			return { sessionId: null };
		},
	});
	stub(meter, {
		authorizeBoot: async () => ({ bootId: "boot_1" }),
		attachBootSession: async () => {},
		releaseBoot: async () => {},
	});
	stub(db, rowUpdate(false));

	test("stops the box it made and leaves it to the cleanup job, and fails the chat moves into it with the organization it had", async () => {
		failedInto.length = 0;
		expect(await provisionCloudWorkspace({ cloudWorkspaceId: "ws_1" })).toBe(
			"skipped",
		);
		expect(stopped).toEqual(["ws-box"]);
		expect(deleted).toEqual([]);
		expect(failedInto).toEqual([
			expect.objectContaining({ id: "ws_1", organizationId: "org_1" }),
		]);
	});
});
