import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { HOST_ROUTER_ACCOUNTS_QUERY_KEY } from "renderer/hooks/host-service/useHostAgentRouter";
import { HOST_USAGE_QUOTA_QUERY_KEY } from "renderer/hooks/host-service/useHostUsageQuota";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useSetAccountOrder } from "./useSetAccountOrder";

test("a cold router failure shows the saved list read-only until the live list loads", async () => {
	const host = "http://host.test";
	const client = new QueryClient({
		defaultOptions: {
			queries: { retry: false, retryOnMount: false, refetchOnMount: false },
		},
	});
	const key = [...HOST_ROUTER_ACCOUNTS_QUERY_KEY, host];
	const agent = "claude";
	const local = ["a", "b"].map((selection) => ({
		agent,
		selection,
		accountKey: selection,
		email: `${selection}@example.test`,
		credentialKind: "subscription",
		status: "ok",
	}));
	const saved = {
		accounts: [
			{
				agent,
				id: "work",
				kind: "subscription",
				quota: [],
				status: "ok",
				email: "b@example.test",
			},
			{ agent, id: "managed", kind: "subscription", quota: [], status: "ok" },
		],
		accountOrder: ["local:b", "router:managed", "local:a"].map((key) => ({
			agent,
			key,
		})),
	};
	client.setQueryData([...HOST_USAGE_QUOTA_QUERY_KEY, host], local);
	client.setQueryData([...key, "snapshot"], saved);
	await client.prefetchQuery({
		queryKey: key,
		queryFn: () => Promise.reject(new Error("router offline")),
	});
	const { result, rerender, unmount } = renderHook(
		() => {
			const { orderedAccounts, accountsFor, orderedAccountKey } =
				useAgentAccounts(host);
			return {
				focused: orderedAccountKey("router:work"),
				rows: orderedAccounts.map((row) => row.accountKey),
				choices: accountsFor("claude").map((row) => row.accountKey),
				setOrder: useSetAccountOrder(host).setOrder,
			};
		},
		{
			wrapper: ({ children }) => (
				<QueryClientProvider client={client}>{children}</QueryClientProvider>
			),
		},
	);
	try {
		expect(result.current.rows).toEqual(["b", "router:managed", "a"]);
		expect(result.current.choices).toEqual(["b", "a"]);
		expect(result.current.setOrder).toBeUndefined();
		expect(result.current.focused).toBe("b");
		client.setQueryData(key, saved);
		rerender();
		expect(result.current.focused).toBe("router:work");
		expect(result.current.rows).toEqual(["router:work", "router:managed", "a"]);
		client.setQueryData(key, { ...saved, accounts: [] });
		rerender();
		expect(result.current.rows).toEqual(["b", "a"]);
		expect(result.current.setOrder).toBeFunction();
	} finally {
		unmount();
		client.clear();
	}
});
