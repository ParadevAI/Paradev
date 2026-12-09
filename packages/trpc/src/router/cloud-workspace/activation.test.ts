import { beforeEach, describe, expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import { userError } from "../../i18n-error";
import * as analytics from "../../lib/analytics";
import {
	AUTOMATION_CREATE,
	cloudActivationTracking,
	cloudCreateFailureReason,
	cloudCreateOrigin,
	sendCloudWorkspaceCreateFailed,
} from "./activation";
import * as environmentSource from "./environment-source";
import * as priorDays from "./prior-cloud-days";

const captured: unknown[] = [];
stub(analytics.posthog, {
	capture: (event: unknown) => {
		captured.push(event);
	},
	flush: async () => {},
});
stub(priorDays, { priorCloudWorkspaceDays: async () => 2 });
let linkedProject: string | null = null;
let sourceFails = false;
stub(environmentSource, {
	environmentSource: async () => {
		if (sourceFails) throw new Error("database down");
		return { projectId: linkedProject, repositoryId: "repo-1" };
	},
});

beforeEach(() => {
	captured.length = 0;
	linkedProject = null;
	sourceFails = false;
});

const PERSON = { client: null, agentCaller: null, sandboxCaller: null };
const IDS = {
	userId: "user-1",
	organizationId: "org-1",
	fromOnboarding: false,
	move: false,
};
const WORKSPACE = {
	id: "ws-1",
	organizationId: "org-1",
	environmentId: "env-1",
	branch: "fix/login",
	createdAt: new Date("2026-12-08T10:00:00Z"),
};

function refusal(i18nKey: string) {
	return userError({ code: "FORBIDDEN", message: "refused", i18nKey });
}

describe("cloudCreateFailureReason", () => {
	test("names the refusal a person hit", () => {
		expect(
			cloudCreateFailureReason(
				refusal("serverError.cloudWorkspace.usageLimitReached"),
			),
		).toBe("usage_limit");
		expect(
			cloudCreateFailureReason(
				refusal("serverError.cloudWorkspace.environmentHasNoRepositories"),
			),
		).toBe("no_repos");
		expect(
			cloudCreateFailureReason(
				refusal("serverError.cloudWorkspace.cloudSandboxesAreInternalOnly"),
			),
		).toBe("needs_paid_plan");
	});

	test("calls any other failure other", () => {
		expect(cloudCreateFailureReason(new Error("boom"))).toBe("other");
		expect(
			cloudCreateFailureReason(refusal("serverError.something.else")),
		).toBe("other");
	});
});

describe("cloudCreateOrigin", () => {
	const DESKTOP = { product: "desktop", version: "1.0.0" };
	test.each([
		{
			from: "the web",
			ctx: PERSON,
			origin: { trigger: "user", surface: "web" },
		},
		{
			from: "the onboarding modal",
			ctx: { ...PERSON, client: DESKTOP },
			fromOnboarding: true,
			origin: { trigger: "user", surface: "onboarding" },
		},
		{
			from: "a desktop move to cloud (the host sends no client header)",
			ctx: PERSON,
			move: true,
			origin: { trigger: "user", surface: "move" },
		},
		{
			from: "Slack",
			ctx: {
				...PERSON,
				agentCaller: { transport: "mcp", label: "slack-agent" },
			},
			origin: { trigger: "user", surface: "slack" },
		},
		{
			from: "a Dev",
			ctx: { ...PERSON, agentCaller: { transport: "mcp", label: "dev" } },
			origin: { trigger: "agent_task", surface: "dev" },
		},
		{
			from: "an MCP agent with a label a person typed",
			ctx: {
				...PERSON,
				agentCaller: { transport: "mcp", label: "constructor" },
			},
			origin: { trigger: "agent", surface: "mcp" },
		},
		{
			from: "a CLI an agent runs",
			ctx: { ...PERSON, client: { ...DESKTOP, product: "cli", agent: true } },
			fromOnboarding: true,
			origin: { trigger: "agent", surface: "cli" },
		},
		{
			from: "a cloud box",
			ctx: { ...PERSON, sandboxCaller: { workspaceId: "ws-0" } },
			origin: { trigger: "agent", surface: "web" },
		},
	])("labels a create from $from", ({ ctx, fromOnboarding, move, origin }) => {
		expect(
			cloudCreateOrigin(ctx as never, {
				fromOnboarding: fromOnboarding ?? false,
				move: move ?? false,
			}),
		).toEqual(origin as never);
	});
});

describe("cloudActivationTracking", () => {
	test("sends the create with the workspace, its origin and prior days", async () => {
		await cloudActivationTracking(
			{ ...PERSON, client: { product: "desktop", version: "1.0.0" } },
			IDS,
		).created(WORKSPACE, { agent: "claude", projectId: "project-1" });
		expect(captured).toEqual([
			{
				distinctId: "user-1",
				event: "workspace_created",
				properties: {
					workspace_id: "ws-1",
					organization_id: "org-1",
					project_id: "project-1",
					environment_id: "env-1",
					repository_id: "repo-1",
					branch: "fix/login",
					host_kind: "cloud",
					source: "api",
					trigger: "user",
					surface: "desktop",
					prior_cloud_workspace_days: 2,
					agent: "claude",
				},
				groups: { organization: "org-1" },
			},
		]);
	});

	test("without a picked project, sends the environment's only linked project", async () => {
		linkedProject = "linked-project";
		await cloudActivationTracking(PERSON, IDS).created(WORKSPACE, {
			agent: null,
			projectId: null,
		});
		expect(captured).toMatchObject([
			{ properties: { project_id: "linked-project", environment_id: "env-1" } },
		]);
	});

	test("a picked project wins over the environment's linked project", async () => {
		linkedProject = "linked-project";
		await cloudActivationTracking(PERSON, IDS).created(WORKSPACE, {
			agent: null,
			projectId: "picked-project",
		});
		expect(captured).toMatchObject([
			{ properties: { project_id: "picked-project" } },
		]);
	});

	test("still sends the create when the environment lookup fails", async () => {
		sourceFails = true;
		await cloudActivationTracking(PERSON, IDS).created(WORKSPACE, {
			agent: null,
			projectId: "picked-project",
		});
		expect(captured).toMatchObject([
			{
				event: "workspace_created",
				properties: { project_id: "picked-project", repository_id: null },
			},
		]);
	});

	test("sends no project when nothing names one", async () => {
		await cloudActivationTracking(PERSON, IDS).created(WORKSPACE, {
			agent: null,
			projectId: null,
		});
		expect(captured).toMatchObject([{ properties: { project_id: null } }]);
	});

	test("marks a person who reached a cloud workspace through onboarding", async () => {
		await cloudActivationTracking(PERSON, {
			...IDS,
			fromOnboarding: true,
		}).created(WORKSPACE, { agent: null, projectId: null });
		expect(captured).toMatchObject([
			{
				properties: {
					surface: "onboarding",
					$set: { pro_onboarding_used: true },
				},
			},
		]);
	});

	test("sends a refusal with its reason and throws it on", () => {
		const error = refusal("serverError.cloudWorkspace.cloudNeedsPaidPlan");
		expect(() => cloudActivationTracking(PERSON, IDS).failed(error)).toThrow(
			error,
		);
		expect(captured).toMatchObject([
			{
				event: "workspace_create_failed",
				properties: {
					reason: "needs_paid_plan",
					host_kind: "cloud",
					trigger: "user",
				},
			},
		]);
	});

	test("sends nothing for a client with telemetry off", async () => {
		const tracking = cloudActivationTracking(
			{
				...PERSON,
				client: { product: "desktop", version: "1.0.0", telemetryOff: true },
			},
			IDS,
		);
		await tracking.created(WORKSPACE, { agent: null, projectId: null });
		const error = new Error("boom");
		expect(() => tracking.failed(error)).toThrow(error);
		expect(captured).toEqual([]);
	});
});

describe("sendCloudWorkspaceCreateFailed", () => {
	test("sends an automation's failed create with its trigger and reason", () => {
		sendCloudWorkspaceCreateFailed({
			userId: "owner-1",
			organizationId: "org-1",
			origin: AUTOMATION_CREATE,
			error: refusal("serverError.cloudWorkspace.usageLimitReached"),
		});
		expect(captured).toEqual([
			{
				distinctId: "owner-1",
				event: "workspace_create_failed",
				properties: {
					host_kind: "cloud",
					source: "api",
					trigger: "automation",
					surface: "automation",
					reason: "usage_limit",
				},
				groups: { organization: "org-1" },
			},
		]);
	});
});
