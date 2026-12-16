import { expect, test } from "bun:test";
import type { SwitchSignInTarget } from "../../components/AddAccountDialog";
import { saveClaudeToken } from "./saveClaudeToken";

const PROFILE = "/home/martin/.claude-2";

interface OldLogin {
	isDefault: boolean;
	status: string;
}

function fakeClient({
	before = { isDefault: true, status: "signed_out" },
	after = before,
	failDefault = false,
	failRemove = false,
}: {
	before?: OldLogin;
	after?: OldLogin;
	failDefault?: boolean;
	failRemove?: boolean;
} = {}) {
	const calls: string[] = [];
	const client = {
		usage: {
			quota: {
				query: async (input: { forceRefresh: boolean }) => [
					{
						agent: "claude",
						selection: PROFILE,
						...(input.forceRefresh ? after : before),
					},
				],
			},
			addLocalClaudeToken: {
				mutate: async (input: { replace?: string }) => {
					calls.push(`addLocal ${input.replace ?? "new"}`);
					return { success: true as const };
				},
			},
			removeAccount: {
				mutate: async (input: { selection: string }) => {
					if (failRemove) throw new Error("busy");
					calls.push(`removeLocal ${input.selection}`);
					return { success: true as const };
				},
			},
		},
		agentRouter: {
			addClaudeToken: {
				mutate: async (input: { keepDefault?: boolean }) => {
					calls.push(
						input.keepDefault ? "addManaged keepDefault" : "addManaged",
					);
					return { account: { id: "new-id" } };
				},
			},
			setDefault: {
				mutate: async (input: { id: string }) => {
					if (failDefault) throw new Error("busy");
					calls.push(`setDefault ${input.id}`);
					return {};
				},
			},
		},
	};
	return { calls, client: client as never };
}

const reconnectedProfile: SwitchSignInTarget = {
	credentialKind: "subscription",
	selection: PROFILE,
	label: "dansmarto",
	managed: false,
	reconnecting: true,
	isDefault: true,
};

const save = (client: never, target: SwitchSignInTarget = reconnectedProfile) =>
	saveClaudeToken({
		client,
		token: "sk-ant-oat01-x",
		label: "dansmarto",
		storage: "managed",
		target,
		firstAccount: false,
	});

test("reconnecting the default local account as managed replaces it and keeps it the default", async () => {
	const { calls, client } = fakeClient();

	const result = await save(client);

	expect(calls).toEqual([
		"addManaged",
		"setDefault new-id",
		`removeLocal ${PROFILE}`,
	]);
	expect(result.movedDefault).toBe(true);
});

test("a reconnected account that is not the default is added without taking the default", async () => {
	const { calls, client } = fakeClient({
		before: { isDefault: false, status: "signed_out" },
	});

	const result = await save(client, {
		...reconnectedProfile,
		isDefault: false,
	});

	expect(calls).toEqual(["addManaged keepDefault", `removeLocal ${PROFILE}`]);
	expect(result.movedDefault).toBe(false);
});

test("an account that stopped being the default while the sheet was open does not take it", async () => {
	const { calls, client } = fakeClient({
		before: { isDefault: false, status: "signed_out" },
	});

	await save(client);

	expect(calls).toEqual(["addManaged keepDefault", `removeLocal ${PROFILE}`]);
});

test("a failed default switch keeps the old default login on disk", async () => {
	const { calls, client } = fakeClient({ failDefault: true });

	const result = await save(client);

	expect(calls).toEqual(["addManaged"]);
	expect(result.movedDefault).toBe(false);
	expect(result.defaultError).toBeInstanceOf(Error);
});

test("a login that works again by removal time is not deleted", async () => {
	const { calls, client } = fakeClient({
		after: { isDefault: true, status: "ok" },
	});

	const result = await save(client);

	expect(calls).toEqual(["addManaged", "setDefault new-id"]);
	expect(result.removeError).toBeNull();
});

test("a failed removal still keeps the new managed account", async () => {
	const { client } = fakeClient({ failRemove: true });

	const result = await save(client);

	expect(result.movedDefault).toBe(true);
	expect(result.removeError).toBeInstanceOf(Error);
});

test("switching the sign-in of a working account to managed keeps the old login", async () => {
	const { calls, client } = fakeClient();

	await save(client, { ...reconnectedProfile, reconnecting: false });

	expect(calls).toEqual(["addManaged", "setDefault new-id"]);
});
