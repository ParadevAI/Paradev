import { expect, test } from "bun:test";
import type { SwitchSignInTarget } from "../../components/AddAccountDialog";
import { saveClaudeToken } from "./saveClaudeToken";

function fakeClient() {
	const calls: string[] = [];
	const client = {
		usage: {
			addLocalClaudeToken: {
				mutate: async (input: { replace?: string }) => {
					calls.push(`addLocal ${input.replace ?? "new"}`);
					return { success: true as const };
				},
			},
			removeAccount: {
				mutate: async (input: { selection: string }) => {
					calls.push(`removeLocal ${input.selection}`);
					return { success: true as const };
				},
			},
		},
		agentRouter: {
			addClaudeToken: {
				mutate: async () => {
					calls.push("addManaged");
					return { account: { id: "new-id" } };
				},
			},
			setDefault: {
				mutate: async (input: { id: string }) => {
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
	selection: "/home/martin/.claude-2",
	label: "dansmarto",
	managed: false,
	reconnecting: true,
	isDefault: true,
};

test("reconnecting a local account as managed replaces it, so no duplicate is left", async () => {
	const { calls, client } = fakeClient();

	const result = await saveClaudeToken({
		client,
		token: "sk-ant-oat01-x",
		label: "dansmarto",
		storage: "managed",
		target: reconnectedProfile,
		firstAccount: false,
	});

	expect(calls).toEqual([
		"addManaged",
		"setDefault new-id",
		"removeLocal /home/martin/.claude-2",
	]);
	expect(result.movedDefault).toBe(true);
});

test("a reconnected account that was not the default does not take the default", async () => {
	const { calls, client } = fakeClient();

	await saveClaudeToken({
		client,
		token: "sk-ant-oat01-x",
		label: "dansmarto",
		storage: "managed",
		target: { ...reconnectedProfile, isDefault: false },
		firstAccount: false,
	});

	expect(calls).toEqual(["addManaged", "removeLocal /home/martin/.claude-2"]);
});

test("switching the sign-in of a working account to managed keeps the old login", async () => {
	const { calls, client } = fakeClient();

	await saveClaudeToken({
		client,
		token: "sk-ant-oat01-x",
		label: "work",
		storage: "managed",
		target: { ...reconnectedProfile, reconnecting: false },
		firstAccount: false,
	});

	expect(calls).toEqual(["addManaged", "setDefault new-id"]);
});

test("a failed removal of the old login still keeps the new managed account", async () => {
	const { client } = fakeClient();
	const failing = client as {
		usage: { removeAccount: { mutate: () => Promise<never> } };
	};
	failing.usage.removeAccount.mutate = () => Promise.reject(new Error("busy"));

	const result = await saveClaudeToken({
		client,
		token: "sk-ant-oat01-x",
		label: "dansmarto",
		storage: "managed",
		target: reconnectedProfile,
		firstAccount: false,
	});

	expect(result.movedDefault).toBe(true);
	expect(result.removeError).toBeInstanceOf(Error);
});

test("a failed default switch keeps the new account and still removes the old login", async () => {
	const { calls, client } = fakeClient();
	const failing = client as {
		agentRouter: { setDefault: { mutate: () => Promise<never> } };
	};
	failing.agentRouter.setDefault.mutate = () =>
		Promise.reject(new Error("busy"));

	const result = await saveClaudeToken({
		client,
		token: "sk-ant-oat01-x",
		label: "dansmarto",
		storage: "managed",
		target: reconnectedProfile,
		firstAccount: false,
	});

	expect(calls).toEqual(["addManaged", "removeLocal /home/martin/.claude-2"]);
	expect(result.movedDefault).toBe(false);
	expect(result.defaultError).toBeInstanceOf(Error);
});
