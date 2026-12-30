import { expect, test } from "bun:test";
import {
	QueryClient,
	QueryObserver,
	type QueryObserverOptions,
} from "@tanstack/react-query";
import { queryAnswer } from "./queryAnswer";

function observe(client: QueryClient, options: QueryObserverOptions) {
	const observer = new QueryObserver(client, { retry: false, ...options });
	const stop = observer.subscribe(() => {});
	return { observer, stop };
}

const refuse = () => Promise.reject(new Error("no connection"));

test("a list still loading, or that failed with nothing saved, has not answered", async () => {
	const { observer, stop } = observe(new QueryClient(), {
		queryKey: ["members"],
		queryFn: refuse,
	});
	expect(queryAnswer([observer.getCurrentResult()])).toBe("loading");
	await observer.refetch({ cancelRefetch: false });
	expect(queryAnswer([observer.getCurrentResult()])).toBe("failed");
	stop();
});

test("a failed branch search is not an empty result, though the list before it loaded", async () => {
	const client = new QueryClient();
	client.setQueryData(["branches", ""], ["main"]);
	const { observer, stop } = observe(client, {
		queryKey: ["branches", ""],
		queryFn: refuse,
		staleTime: Number.POSITIVE_INFINITY,
	});
	observer.setOptions({
		queryKey: ["branches", "release"],
		queryFn: refuse,
		retry: false,
		placeholderData: (previous: unknown) => previous,
	});
	expect(observer.getCurrentResult().data).toEqual(["main"]);
	await observer.refetch({ cancelRefetch: false });
	expect(queryAnswer([observer.getCurrentResult()])).toBe("failed");
	stop();
});

test("chats already listed stay the answer when a refetch fails", async () => {
	const client = new QueryClient();
	client.setQueryData(["chats"], ["Plan the search fix"]);
	const { observer, stop } = observe(client, {
		queryKey: ["chats"],
		queryFn: refuse,
		staleTime: Number.POSITIVE_INFINITY,
	});
	await observer.refetch();
	expect(observer.getCurrentResult().isError).toBe(true);
	expect(queryAnswer([observer.getCurrentResult()])).toBe("answered");
	stop();
});
