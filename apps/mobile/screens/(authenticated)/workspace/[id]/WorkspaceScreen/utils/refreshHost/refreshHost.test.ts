import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	environmentManager,
	QueryClient,
	QueryObserver,
} from "@tanstack/react-query";
import { refreshHost } from "./refreshHost";

beforeEach(() => environmentManager.setIsServer(() => false));
afterEach(() =>
	environmentManager.setIsServer(() => typeof window === "undefined"),
);

test("pulling on an offline host asks for its presence again", async () => {
	const client = new QueryClient();
	let online = false;
	const observer = new QueryObserver(client, {
		queryKey: ["hosts-presence", "https://relay", "org:m1"],
		queryFn: async () => online,
	});
	const unsubscribe = observer.subscribe(() => {});
	await observer.refetch();
	expect(observer.getCurrentResult().data).toBe(false);

	online = true;
	await refreshHost(client);
	expect(observer.getCurrentResult().data).toBe(true);

	unsubscribe();
	client.clear();
});
