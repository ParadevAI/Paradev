import { expect, test } from "bun:test";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { isMachineBusy, machineJobKey, machineJobState } from "./machineJobs";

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

test("a size whose resize failed can be asked for again until another job runs", () => {
	const failed = { status: "error", size: "large" } as const;
	expect(machineJobState([failed]).failedSize).toBe("large");
	expect(
		machineJobState([failed, { status: "pending", size: "large" }]),
	).toEqual({ busy: true, pendingSize: "large", failedSize: null });
	expect(machineJobState([failed, { status: "success" }]).failedSize).toBe(
		null,
	);
});
