import { expect, test } from "bun:test";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { isMachineBusy, machineJobKey } from "./machineJobs";

test("a workspace is busy from the moment a job starts until it ends, and only that workspace", async () => {
	const queryClient = new QueryClient();
	const job = Promise.withResolvers<void>();
	const running = new MutationObserver(queryClient, {
		mutationKey: machineJobKey("a"),
		networkMode: "always",
		mutationFn: () => job.promise,
	}).mutate();

	expect(isMachineBusy(queryClient, "a")).toBe(true);
	expect(isMachineBusy(queryClient, "b")).toBe(false);

	job.reject(new Error("the box did not answer"));
	await running.catch(() => {});
	expect(isMachineBusy(queryClient, "a")).toBe(false);
});
