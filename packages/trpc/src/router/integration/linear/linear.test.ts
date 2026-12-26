import { beforeEach, describe, expect, test } from "bun:test";
import { LinearClient } from "@linear/sdk";
import { db } from "@superset/db/client";
import type { SelectConnection } from "@superset/db/schema";
import { stub } from "../../../../test/stub";
import * as connectors from "../../../lib/connectors";
import * as integrationUtils from "../utils";
import * as refresh from "./refresh";
import * as tracker from "./tracker";

const ORGANIZATION_ID = "a0000000-0000-4000-8000-000000000001";

let rows: SelectConnection[] = [];
let loggedOut: string[] = [];
let deletes = 0;

function row(id: string, disconnectedAt: Date | null): SelectConnection {
	return {
		id,
		organizationId: ORGANIZATION_ID,
		connector: "linear",
		connectedByUserId: "user-1",
		authMethod: "api_key",
		accessToken: `key-${id}`,
		refreshToken: null,
		externalUserId: null,
		externalAccountLabel: `workspace-${id}`,
		state: { provider: "linear", newTasksTeamId: `team-${id}` },
		disconnectedAt,
		disconnectReason: disconnectedAt ? "invalid_grant" : null,
	} as unknown as SelectConnection;
}

const ordered = {
	limit: (count: number) => Promise.resolve(rows.slice(0, count)),
	// biome-ignore lint/suspicious/noThenProperty: drizzle query builders are thenable
	then: (resolve: (value: SelectConnection[]) => unknown) => resolve(rows),
};
const selectChain = {
	from: () => selectChain,
	where: () => selectChain,
	orderBy: () => ordered,
	limit: () => Promise.resolve([]),
};
const deleteChain = {
	where: () => {
		deletes += 1;
		const deleted = rows.map(({ id }) => ({ id }));
		rows = [];
		return { returning: () => Promise.resolve(deleted) };
	},
};

stub(db, { select: () => selectChain, delete: () => deleteChain });
stub(integrationUtils, { verifyOrgMembership: async () => ({}) });
stub(connectors, { decryptSecret: async (value: string) => value });
stub(refresh, {
	callLinearForConnection: async (connectionId: string) => {
		loggedOut.push(connectionId);
		return null;
	},
});
stub(tracker, { trackTasksInSupersetWithoutLinear: async () => {} });

const { linearRouter } = await import("./linear");
const { getLinearClient } = await import("./utils");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");

const caller = createCallerFactory(createTRPCRouter({ linear: linearRouter }))(
	createTRPCContext({
		session: {
			user: { id: "user-1", email: "user@example.com" },
			session: { activeOrganizationId: ORGANIZATION_ID },
		} as never,
		auth: {} as never,
		headers: new Headers(),
		sandboxCaller: null,
	}),
);
const input = { organizationId: ORGANIZATION_ID };

beforeEach(() => {
	loggedOut = [];
	deletes = 0;
});

describe("linear connection with more than one row", () => {
	test("one live and one disconnected row: the live row is used", async () => {
		rows = [row("old", new Date()), row("live", null)];
		expect(await caller.linear.getConnection(input)).toMatchObject({
			needsReconnect: false,
			externalOrgName: "workspace-live",
		});
		expect(await getLinearClient(ORGANIZATION_ID, "user-1")).toBeInstanceOf(
			LinearClient,
		);
	});

	test("two live rows: procedures fail with CONFLICT", async () => {
		rows = [row("a", null), row("b", null)];
		await expect(caller.linear.getConnection(input)).rejects.toMatchObject({
			code: "CONFLICT",
		});
		await expect(caller.linear.getTeams(input)).rejects.toMatchObject({
			code: "CONFLICT",
		});
		await expect(caller.linear.workspace(input)).rejects.toMatchObject({
			code: "CONFLICT",
		});
	});

	test("disconnect removes every row", async () => {
		rows = [row("a", null), row("b", new Date())];
		expect(await caller.linear.disconnect(input)).toEqual({ success: true });
		expect(loggedOut.sort()).toEqual(["a", "b"]);
		expect(deletes).toBe(1);
		expect(rows).toEqual([]);
	});
});

describe("linear connection with one row", () => {
	test("a disconnected row still reports needsReconnect", async () => {
		rows = [row("only", new Date())];
		expect(await caller.linear.getConnection(input)).toMatchObject({
			needsReconnect: true,
			externalOrgName: "workspace-only",
		});
		expect(await getLinearClient(ORGANIZATION_ID, "user-1")).toBeNull();
	});

	test("disconnect removes it", async () => {
		rows = [row("only", null)];
		expect(await caller.linear.disconnect(input)).toEqual({ success: true });
		expect(loggedOut).toEqual(["only"]);
		expect(rows).toEqual([]);
	});

	test("disconnect without a row reports it", async () => {
		rows = [];
		expect(await caller.linear.disconnect(input)).toEqual({
			success: false,
			error: "No connection found",
		});
	});
});
