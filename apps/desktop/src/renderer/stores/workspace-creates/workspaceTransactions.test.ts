import { beforeEach, describe, expect, it } from "bun:test";
import { useWorkspaceTransactionsStore } from "./workspaceTransactions";

const workspaceId = "workspace-1";

function transaction(
	id: string,
	type: "insert" | "update",
	promise: Promise<unknown>,
) {
	return {
		id,
		state: "persisting" as const,
		createdAt: new Date(0),
		mutations: [{ type }],
		isPersisted: { promise },
	};
}

function pending() {
	return useWorkspaceTransactionsStore.getState().byWorkspaceId[workspaceId];
}

describe("useWorkspaceTransactionsStore", () => {
	beforeEach(() => {
		useWorkspaceTransactionsStore.setState({ byWorkspaceId: {} });
	});

	it("keeps a pending create when a write to the same workspace fails", async () => {
		const { track } = useWorkspaceTransactionsStore.getState();
		const create = Promise.withResolvers<void>();
		track(workspaceId, transaction("create", "insert", create.promise));

		const update = Promise.reject(new Error("Workspace not found"));
		track(workspaceId, transaction("update", "update", update));
		expect(pending()?.type).toBe("insert");

		await update.catch(() => {});
		expect(pending()?.type).toBe("insert");

		create.resolve();
		await create.promise;
		expect(pending()).toBeUndefined();
	});

	it("tracks a write to a created workspace until it settles", async () => {
		const { track } = useWorkspaceTransactionsStore.getState();
		const update = Promise.withResolvers<void>();
		track(workspaceId, transaction("update", "update", update.promise));
		expect(pending()?.type).toBe("update");

		update.resolve();
		await update.promise;
		expect(pending()).toBeUndefined();
	});
});
