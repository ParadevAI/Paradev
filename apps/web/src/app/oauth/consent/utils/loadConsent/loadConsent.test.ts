import { describe, expect, mock, test } from "bun:test";
import { loadConsent } from "./loadConsent";

describe("loadConsent", () => {
	test("starts all reads before the session resolves", async () => {
		let resolveSession!: (session: { id: string }) => void;
		const listOrganizations = mock(async () => [{ id: "org-a" }]);
		const findClient = mock(async () => ({ name: "CLI" }));

		const loading = loadConsent({
			getSession: () =>
				new Promise((resolve) => {
					resolveSession = resolve;
				}),
			listOrganizations,
			findClient,
		});
		expect(listOrganizations).toHaveBeenCalledTimes(1);
		expect(findClient).toHaveBeenCalledTimes(1);

		resolveSession({ id: "session" });
		expect(await loading).toEqual({
			session: { id: "session" },
			organizations: [{ id: "org-a" }],
			client: { name: "CLI" },
		});
	});

	test("returns null without a session, even when the other reads fail", async () => {
		expect(
			await loadConsent({
				getSession: async () => null,
				listOrganizations: () => Promise.reject(new Error("UNAUTHORIZED")),
				findClient: async () => undefined,
			}),
		).toBeNull();
	});

	test("throws a read error when signed in", async () => {
		await expect(
			loadConsent({
				getSession: async () => ({ id: "session" }),
				listOrganizations: () => Promise.reject(new Error("boom")),
				findClient: async () => undefined,
			}),
		).rejects.toThrow("boom");
	});

	test("runs a lazy query once", async () => {
		let runs = 0;
		const lazyQuery = {
			// biome-ignore lint/suspicious/noThenProperty: mimics a Drizzle query
			then<T>(resolve: (client: { name: string }) => T) {
				runs++;
				return Promise.resolve({ name: "CLI" }).then(resolve);
			},
		};

		await loadConsent({
			getSession: async () => ({ id: "session" }),
			listOrganizations: async () => [],
			findClient: () => lazyQuery,
		});

		expect(runs).toBe(1);
	});
});
