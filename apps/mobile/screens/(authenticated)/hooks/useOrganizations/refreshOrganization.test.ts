import { expect, test } from "bun:test";
import { refreshOrganization } from "./refreshOrganization";

test("a failed refresh leaves the old organization active", async () => {
	const state = {
		data: { session: { activeOrganizationId: "free" } },
		isRefetching: false,
		error: new Error("offline"),
		refetch: async () => {},
	};
	expect(
		await refreshOrganization(
			{
				get: () => state,
				listen: () => {
					throw new Error("unexpected subscription");
				},
			},
			"pro",
		),
	).toBe(false);
});

test("waits for the replacement refresh when a cookie change cancels the first request", async () => {
	const state = {
		data: { session: { activeOrganizationId: "free" } },
		isRefetching: true,
		refetch: async () => {},
	};
	let subscribed = false;
	const result = await refreshOrganization(
		{
			get: () => state,
			listen: (listener) => {
				subscribed = true;
				queueMicrotask(() => {
					state.isRefetching = false;
					state.data.session.activeOrganizationId = "pro";
					listener(state);
				});
				return () => {
					subscribed = false;
				};
			},
		},
		"pro",
	);
	expect(result).toBe(true);
	expect(subscribed).toBe(false);
});
