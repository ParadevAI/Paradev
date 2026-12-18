import { expect, test } from "bun:test";
import { stopForegroundProcesses } from "./foreground-jobs";

test("a replaced turn's foreground processes stop; its background jobs and other sessions' keep running", async () => {
	const running = (processId: string, sessionId: string) => ({
		processId,
		sessionId,
		status: "running" as const,
		startedAt: "2026-12-16T10:00:00.000Z",
		endedAt: null,
		exitCode: null,
	});
	const terminated: string[] = [];
	const box = {
		processList: async () => ({
			processes: [
				running("j_build", "s-1"),
				running("j_server", "s-1"),
				running("j_other", "s-2"),
			],
		}),
		processTerminate: async ({ processId }: { processId: string }) => {
			terminated.push(processId);
			return { status: "killed" as const };
		},
	};
	const stopped = await stopForegroundProcesses(
		box,
		"s-1",
		new Set(["j_server"]),
	);
	expect(stopped).toEqual(["j_build"]);
	expect(terminated).toEqual(["j_build"]);
});
