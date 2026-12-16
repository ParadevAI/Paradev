import { expect, test } from "bun:test";
import type { StartedJob } from "@superset/dev-runtime/runTurnStep";
import { type JobRow, jobSink } from "./job-sink";

test("each background start has one row and one watcher, also when a retried step starts it again", async () => {
	const rows = new Map<string, JobRow>();
	const watched: string[] = [];
	const started = jobSink(
		{
			insert: async (row) => {
				const key = `${row.agentId}:${row.id}`;
				if (rows.has(key)) return false;
				rows.set(key, row);
				return true;
			},
			watch: async (agentId, jobId) => {
				watched.push(`${agentId}:${jobId}`);
			},
		},
		{ agentId: "dev-1", groupId: "chat-1", turnId: "turn-1" },
	);
	const shell: StartedJob = {
		shellId: "bash_1",
		jobId: "j_aaa",
		sessionId: "s-1",
		command: "bun test --watch",
		kind: "shell",
	};
	const monitor: StartedJob = {
		shellId: "bash_2",
		jobId: "j_bbb",
		sessionId: "s-1",
		command: "tail -f app.log",
		kind: "monitor",
		pattern: "ERROR",
	};
	await started(shell);
	await started(monitor);
	await started(shell);
	expect([...rows.values()]).toEqual([
		{
			id: "j_aaa",
			agentId: "dev-1",
			groupId: "chat-1",
			turnId: "turn-1",
			kind: "shell",
			notifyPattern: null,
		},
		{
			id: "j_bbb",
			agentId: "dev-1",
			groupId: "chat-1",
			turnId: "turn-1",
			kind: "monitor",
			notifyPattern: "ERROR",
		},
	]);
	expect(watched).toEqual(["dev-1:j_aaa", "dev-1:j_bbb"]);
});
