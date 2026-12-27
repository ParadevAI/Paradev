import { expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";
import { sandboxCredentialHeader } from "./access";
import { resolveSandboxCaller } from "./api-credential";

const id = crypto.randomUUID();
const row = {
	id,
	createdByUserId: crypto.randomUUID(),
	organizationId: crypto.randomUUID(),
};
let event: { id: number; banned: boolean } | undefined;
stub(db.query.cloudWorkspaces, { findFirst: async () => row });
stub(db.query.members, { findFirst: async () => ({}) });
stub(db.query.accountBanEvents, { findFirst: async () => event });

test("a reprovisioned workspace needs the new credential after a lift", async () => {
	const old = await sandboxCredentialHeader(id);
	expect((await resolveSandboxCaller(old))?.userId).toBe(row.createdByUserId);
	event = { id: 1, banned: true };
	expect(await resolveSandboxCaller(old)).toBeNull();
	const during = await sandboxCredentialHeader(id, 1);
	expect(await resolveSandboxCaller(during)).toBeNull();
	event = { id: 2, banned: false };
	for (const stale of [old, during, `${old}.2`])
		expect(await resolveSandboxCaller(stale)).toBeNull();
	expect(
		(await resolveSandboxCaller(await sandboxCredentialHeader(id, 2)))
			?.workspaceId,
	).toBe(id);
});
