import { expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../../test/stub";

const ATTACHMENT =
	"https://github.com/user-attachments/assets/eba1526e-7388-4ed6-b058-c2ffcca091dd";
const ORGANIZATION_ID = "00000000-0000-4000-8000-000000000002";

let member = true;
const connectionLookups: unknown[] = [];
stub(db.query.members, {
	findFirst: async () => (member ? { id: "membership" } : undefined),
});
stub(db.query.githubUserConnections, {
	findFirst: async (query: unknown) => {
		connectionLookups.push(query);
		return undefined;
	},
});

const { pullRequestProcedures } = await import("./pull-request-procedures");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");

const caller = createCallerFactory(createTRPCRouter(pullRequestProcedures))(
	createTRPCContext({
		session: {
			user: { id: "user-1", email: "user@example.com" },
			session: { activeOrganizationId: ORGANIZATION_ID },
		} as never,
		auth: {} as never,
		headers: new Headers(),
	}),
);

const input = {
	organizationId: ORGANIZATION_ID,
	repoFullName: "acme/widgets",
	url: ATTACHMENT,
};

test("an attachment is null for a member with no GitHub connection", async () => {
	member = true;
	connectionLookups.length = 0;
	expect(await caller.getAttachmentUrl(input)).toEqual({ url: null });
	expect(connectionLookups).toHaveLength(1);
});

test("an attachment is refused outside the organization, before any token is read", async () => {
	member = false;
	connectionLookups.length = 0;
	await expect(caller.getAttachmentUrl(input)).rejects.toMatchObject({
		code: "FORBIDDEN",
	});
	expect(connectionLookups).toEqual([]);
});

test("only a github.com upload URL is accepted", async () => {
	member = true;
	await expect(
		caller.getAttachmentUrl({ ...input, url: "https://example.com/x.png" }),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
});
