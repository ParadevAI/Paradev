import { expect, test } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { refetchOrReset } from "./refetchOrReset";

const queryKey = ["accounts"];

function watch(answers: (() => Promise<string>)[]) {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	queryClient.setQueryData(queryKey, "before");
	const observer = new QueryObserver(queryClient, {
		queryKey,
		staleTime: Number.POSITIVE_INFINITY,
		queryFn: () => answers.shift()?.() ?? new Promise<string>(() => {}),
	});
	const stop = observer.subscribe(() => {});
	return { queryClient, stop };
}

test("a change is read back", async () => {
	const { queryClient, stop } = watch([() => Promise.resolve("after")]);
	expect(await refetchOrReset<string>(queryClient, queryKey)).toBe("after");
	stop();
});

test("the answer from before a change does not stay when the read fails", async () => {
	const { queryClient, stop } = watch([() => Promise.reject(new Error("no"))]);
	expect(await refetchOrReset(queryClient, queryKey)).toBeUndefined();
	expect(queryClient.getQueryState(queryKey)).toMatchObject({
		data: undefined,
		status: "pending",
	});
	stop();
});
