import { describe, expect, mock, test } from "bun:test";
import { loadForOrganization } from "./loadForOrganization";

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});
	return { promise, resolve };
}

describe("loadForOrganization", () => {
	test("starts the reads before the organization resolves", async () => {
		const organization = deferred<{ id: string } | null>();
		const read = mock((organizationId: string) => ({
			connection: Promise.resolve(`connection of ${organizationId}`),
		}));

		const loading = loadForOrganization({
			activeOrganizationId: "org-a",
			myOrganization: () => organization.promise,
			read,
		});
		expect(read).toHaveBeenCalledWith("org-a");

		organization.resolve({ id: "org-a" });
		const loaded = await loading;
		expect(read).toHaveBeenCalledTimes(1);
		expect(await loaded?.reads.connection).toBe("connection of org-a");
	});

	test("reads again when the organization is not the session's", async () => {
		const read = mock((organizationId: string) => ({
			connection:
				organizationId === "org-a"
					? Promise.reject(new Error("FORBIDDEN"))
					: Promise.resolve(`connection of ${organizationId}`),
		}));

		const loaded = await loadForOrganization({
			activeOrganizationId: "org-a",
			myOrganization: async () => ({ id: "org-b" }),
			read,
		});

		expect(loaded?.organization.id).toBe("org-b");
		expect(await loaded?.reads.connection).toBe("connection of org-b");
	});

	test("waits for the organization when the session has none", async () => {
		const read = mock((organizationId: string) => ({
			connection: Promise.resolve(organizationId),
		}));

		const loaded = await loadForOrganization({
			activeOrganizationId: null,
			myOrganization: async () => ({ id: "org-b" }),
			read,
		});

		expect(read).toHaveBeenCalledTimes(1);
		expect(await loaded?.reads.connection).toBe("org-b");
	});

	test("returns null without an organization and drops failed reads", async () => {
		const loaded = await loadForOrganization({
			activeOrganizationId: "org-a",
			myOrganization: async () => null,
			read: () => ({ connection: Promise.reject(new Error("FORBIDDEN")) }),
		});

		expect(loaded).toBeNull();
	});

	test("a read started late that is never awaited does not reject unhandled", async () => {
		const unhandled: unknown[] = [];
		const onUnhandled = (reason: unknown) => unhandled.push(reason);
		process.on("unhandledRejection", onUnhandled);
		try {
			const loaded = await loadForOrganization({
				activeOrganizationId: null,
				myOrganization: async () => ({ id: "org-b" }),
				read: () => ({
					syncAllowed: Promise.resolve(false),
					installations: Promise.reject(new Error("read failed")),
				}),
			});
			expect(await loaded?.reads.syncAllowed).toBe(false);
			await new Promise((resolve) => setImmediate(resolve));
		} finally {
			process.off("unhandledRejection", onUnhandled);
		}

		expect(unhandled).toEqual([]);
	});
});
