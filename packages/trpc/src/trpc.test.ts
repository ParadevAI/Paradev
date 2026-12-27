import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import type { TRPCError } from "@trpc/server";
import { z } from "zod";
import { stub } from "../test/stub";
import { posthog } from "./lib/analytics";

const CREATOR_ORGS = ["box-org", "other-org"];
let membership: { id: string } | undefined = { id: "membership" };

stub(db.query.members, {
	findMany: async () =>
		CREATOR_ORGS.map((organizationId) => ({ organizationId })),
	findFirst: async () => membership,
});
const flagsOn = new Set<string>();
stub(posthog, {
	capture: () => {},
	isFeatureEnabled: async (flag: string, distinctId: string) =>
		flagsOn.has(`${flag}@${distinctId}`),
});

const {
	createCallerFactory,
	createTRPCContext,
	createTRPCRouter,
	DEBUG_VIEW_FLAG,
	debugProcedure,
	personProcedure,
} = await import("./trpc");
const { isMember } = await import("./lib/cloud-guards");

const reached = personProcedure.mutation(() => "reached");
const organizationInput = z.object({ organizationId: z.string() });

const router = createTRPCRouter({
	cloudWorkspace: createTRPCRouter({
		list: personProcedure.query(async ({ ctx }) => {
			const visible: string[] = [];
			for (const id of CREATOR_ORGS) {
				if (await isMember(ctx, id)) visible.push(id);
			}
			return visible;
		}),
		delete: reached,
		rename: reached,
		setDescription: reached,
		sleep: reached,
		unarchive: reached,
		setVisibility: reached,
		restart: reached,
	}),
	connectors: createTRPCRouter({
		connectApiKey: personProcedure
			.input(organizationInput)
			.mutation(() => "reached"),
		disconnect: reached,
		status: personProcedure.input(organizationInput).query(() => "reached"),
	}),
	plugins: createTRPCRouter({
		organization: createTRPCRouter({
			sources: createTRPCRouter({ add: reached }),
		}),
	}),
	debug: createTRPCRouter({
		organization: debugProcedure.query(({ ctx }) => ctx.activeOrganizationId),
	}),
	user: createTRPCRouter({
		myOrganization: personProcedure.query(
			({ ctx }) => ctx.activeOrganizationId,
		),
	}),
});

const BOX = {
	workspaceId: "box",
	organizationId: "box-org",
	userId: "creator",
};

const session = {
	user: { id: "creator", email: "creator@example.com" },
	session: { activeOrganizationId: "box-org" },
};

const callerFor = ({
	sandboxCaller = BOX as typeof BOX | null,
	organization,
	tokenOrganizations,
}: {
	sandboxCaller?: typeof BOX | null;
	organization?: string;
	tokenOrganizations?: string[];
} = {}) => {
	const headers = new Headers();
	if (organization) headers.set("x-superset-organization-id", organization);
	return createCallerFactory(router)(
		createTRPCContext({
			session: (tokenOrganizations
				? {
						...session,
						session: {
							activeOrganizationId: null,
							organizationIds: tokenOrganizations,
						},
					}
				: session) as never,
			auth: {} as never,
			headers,
			sandboxCaller,
		}),
	);
};

const outcome = async (call: () => Promise<unknown>) => {
	try {
		return await call();
	} catch (error) {
		return (error as TRPCError).code;
	}
};

describe("what a cloud workspace may call", () => {
	const box = callerFor();

	test.each([
		["delete", () => box.cloudWorkspace.delete()],
		["rename", () => box.cloudWorkspace.rename()],
		["restart", () => box.cloudWorkspace.restart()],
		["setDescription", () => box.cloudWorkspace.setDescription()],
		["sleep", () => box.cloudWorkspace.sleep()],
		["unarchive", () => box.cloudWorkspace.unarchive()],
	])("a box reaches cloudWorkspace.%s", async (_name, call) => {
		expect(await outcome(call)).toBe("reached");
	});

	test.each([
		[
			"plugins.organization.sources.add",
			() => box.plugins.organization.sources.add(),
		],
		[
			"connectors.connectApiKey",
			() => box.connectors.connectApiKey({ organizationId: "box-org" }),
		],
	])("a box reaches %s", async (_name, call) => {
		expect(await outcome(call)).toBe("reached");
	});

	test.each([
		["cloudWorkspace.setVisibility", () => box.cloudWorkspace.setVisibility()],
		["connectors.disconnect", () => box.connectors.disconnect()],
	])("a box is refused %s", async (_name, call) => {
		expect(await outcome(call)).toBe("FORBIDDEN");
	});

	test("a signed-in client is not narrowed", async () => {
		const client = callerFor({ sandboxCaller: null });
		expect(await outcome(() => client.cloudWorkspace.setVisibility())).toBe(
			"reached",
		);
	});
});

describe("the organization a cloud workspace acts in", () => {
	test("a box is a member of its own organization only", async () => {
		expect(await callerFor().cloudWorkspace.list()).toEqual(["box-org"]);
	});

	test("a box may not name another of its creator's organizations", async () => {
		expect(
			await outcome(() =>
				callerFor({ organization: "other-org" }).user.myOrganization(),
			),
		).toBe("FORBIDDEN");
	});

	test.each([
		[
			"connectors.connectApiKey",
			() =>
				callerFor().connectors.connectApiKey({ organizationId: "other-org" }),
		],
		[
			"connectors.status",
			() => callerFor().connectors.status({ organizationId: "other-org" }),
		],
	])("a box may not name another organization in the input of %s", async (_name, call) => {
		expect(await outcome(call)).toBe("FORBIDDEN");
	});

	test("a box may name its own organization", async () => {
		const box = callerFor({ organization: "box-org" });
		expect(await box.user.myOrganization()).toBe("box-org");
		expect(await box.cloudWorkspace.list()).toEqual(["box-org"]);
	});

	test("a signed-in client keeps every organization it belongs to", async () => {
		const client = callerFor({
			sandboxCaller: null,
			organization: "other-org",
		});
		expect(await client.cloudWorkspace.list()).toEqual(CREATOR_ORGS);
		expect(await client.user.myOrganization()).toBe("other-org");
	});
});

describe("a bearer's token", () => {
	test("vouches for the organizations it lists without a lookup", async () => {
		membership = undefined;
		try {
			const bearer = callerFor({
				sandboxCaller: null,
				organization: "other-org",
				tokenOrganizations: ["other-org"],
			});
			expect(await bearer.user.myOrganization()).toBe("other-org");
			expect(await bearer.cloudWorkspace.list()).toEqual(["other-org"]);
		} finally {
			membership = { id: "membership" };
		}
	});

	test("an organization joined since the token was minted is looked up", async () => {
		const bearer = callerFor({
			sandboxCaller: null,
			organization: "other-org",
			tokenOrganizations: ["box-org"],
		});
		expect(await bearer.user.myOrganization()).toBe("other-org");
	});
});

describe("a debug procedure", () => {
	const person = callerFor({ sandboxCaller: null });

	test("is refused while the debug flag is off for the organization", async () => {
		expect(await outcome(() => person.debug.organization())).toBe("FORBIDDEN");
	});

	test("is reached when the flag is on for the organization the caller acts in", async () => {
		flagsOn.add(`${DEBUG_VIEW_FLAG}@box-org`);
		try {
			expect(await person.debug.organization()).toBe("box-org");
			expect(
				await outcome(() =>
					callerFor({
						sandboxCaller: null,
						organization: "other-org",
					}).debug.organization(),
				),
			).toBe("FORBIDDEN");
		} finally {
			flagsOn.clear();
		}
	});

	test("follows the rule AGENTS.md writes down, with the flag it names", async () => {
		const guide = await Bun.file(
			new URL("../AGENTS.md", import.meta.url),
		).text();
		const rule = guide.slice(guide.indexOf("## Debug procedures"));
		expect(rule).toContain("no compatibility promise");
		expect(rule).toContain("No product screen may depend on it");
		expect(rule).toContain(`\`${DEBUG_VIEW_FLAG}\``);
	});

	test("is refused to a cloud workspace even with the flag on", async () => {
		flagsOn.add(`${DEBUG_VIEW_FLAG}@box-org`);
		try {
			expect(await outcome(() => callerFor().debug.organization())).toBe(
				"FORBIDDEN",
			);
		} finally {
			flagsOn.clear();
		}
	});
});

describe("a caller outside the organization it asks for", () => {
	test("is told which account it is signed in as and how to fix it", async () => {
		membership = undefined;
		try {
			const client = callerFor({
				sandboxCaller: null,
				organization: "foreign-org",
			});
			const error = (await client.user
				.myOrganization()
				.catch((thrown: unknown) => thrown)) as TRPCError;
			expect(error.code).toBe("FORBIDDEN");
			expect(error.message).toContain("foreign-org");
			expect(error.message).toContain("creator@example.com");
			expect(error.message).toContain("paradev auth login");
		} finally {
			membership = { id: "membership" };
		}
	});
});

describe("usage telemetry for a client call", () => {
	const capturedFor = async (headers: Record<string, string>) => {
		const events: unknown[] = [];
		const realCapture = posthog.capture;
		const realRandom = Math.random;
		posthog.capture = ((event: unknown) => {
			events.push(event);
		}) as typeof posthog.capture;
		Math.random = () => 0;
		try {
			await createCallerFactory(router)(
				createTRPCContext({
					session: session as never,
					auth: {} as never,
					headers: new Headers(headers),
				}),
			).user.myOrganization();
		} finally {
			posthog.capture = realCapture;
			Math.random = realRandom;
		}
		return events.length;
	};

	test("is recorded for a client that does not say telemetry is off", async () => {
		expect(await capturedFor({ "x-superset-client": "desktop/2.0.12" })).toBe(
			1,
		);
	});

	test("is not recorded for a client whose telemetry setting is off", async () => {
		expect(
			await capturedFor({
				"x-superset-client": "desktop/2.0.12",
				"x-superset-telemetry": "off",
			}),
		).toBe(0);
	});
});
