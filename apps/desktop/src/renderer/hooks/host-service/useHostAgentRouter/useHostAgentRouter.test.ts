import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import {
	forgetRemovedAccount,
	HOST_ROUTER_ACCOUNTS_QUERY_KEY,
} from "./useHostAgentRouter";

test("a removed managed account stays gone if the next live read fails", async () => {
	const client = new QueryClient();
	const host = "http://host.test";
	const live = [...HOST_ROUTER_ACCOUNTS_QUERY_KEY, host];
	const snapshot = [...live, "snapshot"];
	const otherHost = [...HOST_ROUTER_ACCOUNTS_QUERY_KEY, "http://other.test"];
	const data = {
		accounts: [{ id: "work" }, { id: "home" }],
		accountOrder: [{ key: "router:work" }, { key: "local:home" }],
	};
	for (const key of [live, snapshot, otherHost]) client.setQueryData(key, data);
	try {
		await forgetRemovedAccount(client, host, "work");
		await client.prefetchQuery({
			queryKey: live,
			queryFn: () => Promise.reject(new Error("offline")),
			retry: false,
		});
		for (const key of [live, snapshot])
			expect(client.getQueryData(key)).toEqual({
				accounts: [{ id: "home" }],
				accountOrder: [{ key: "local:home" }],
			});
		expect(client.getQueryData(otherHost)).toEqual(data);
	} finally {
		client.clear();
	}
});
