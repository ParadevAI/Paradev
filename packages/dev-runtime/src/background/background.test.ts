import { describe, expect, test } from "bun:test";
import {
	commandEnd,
	jobLogPath,
	monitorEnd,
	monitorEvent,
	noticeText,
} from "./background.ts";

describe("background notices", () => {
	test("are Claude Code's envelope, escaped, with only the fields given", () => {
		expect(
			noticeText(
				{ id: "res-1", kind: "agent" },
				{
					status: "completed",
					summary: 'Agent "flights" finished',
					result: "<b>12th</b> & cheapest",
					usage: "3 steps, 20 s",
				},
			),
		).toBe(
			[
				"[Background notice: work you started ended. This is the system, not a message from anyone in the chat.]",
				"<task-notification>",
				"<task-id>res-1</task-id>",
				"<task-type>agent</task-type>",
				"<status>completed</status>",
				'<summary>Agent "flights" finished</summary>',
				"<result>&lt;b&gt;12th&lt;/b&gt; &amp; cheapest</result>",
				"<usage>3 steps, 20 s</usage>",
				"</task-notification>",
			].join("\n"),
		);
	});

	test("a monitor's event does not say the work ended", () => {
		const text = noticeText(
			{ id: "mon-1", kind: "monitor" },
			monitorEvent("deploys", ["deployed v42"]),
		);
		expect(text).toStartWith(
			"[Background notice: a monitor you started saw something. This is the system,",
		);
		expect(text).not.toContain("ended");
	});

	test("a command's end says how it ended, with its output file and last lines", () => {
		const base = {
			description: "the build",
			lifeMs: 30 * 60_000,
			outputFile: "/agent/.exec/jobs/s/j.log",
			output: "a\nb\n",
		};
		expect(commandEnd({ ...base, exitCode: 0, how: "exited" })).toEqual({
			status: "completed",
			summary: 'Command "the build" exited with code 0',
			outputFile: base.outputFile,
			result: "a\nb",
		});
		expect(commandEnd({ ...base, exitCode: 2, how: "exited" }).status).toBe(
			"failed",
		);
		expect(
			commandEnd({ ...base, exitCode: null, how: "expired" }).summary,
		).toBe('Command "the build" was stopped after its 30 min limit');
		expect(
			commandEnd({ ...base, exitCode: null, how: "lost", output: "" }),
		).toMatchObject({ status: "lost", result: "(no output)" });
	});

	test("a monitor's lines are an event; its end says why it stopped", () => {
		expect(monitorEvent("deploys", ["one", "two"])).toEqual({
			status: "event",
			summary: 'Monitor "deploys" saw 2 new lines',
			result: "one\ntwo",
		});
		const base = {
			description: "deploys",
			lifeMs: 5 * 60_000,
			perHour: 30,
			outputFile: "f",
			output: "",
		};
		expect(monitorEnd({ ...base, exitCode: null, how: "expired" })).toEqual({
			status: "completed",
			summary:
				'Monitor "deploys" ended after 5 min; start it again if you still need it',
			outputFile: "f",
		});
		expect(
			monitorEnd({ ...base, exitCode: null, how: "flooded" }),
		).toMatchObject({
			status: "failed",
			summary:
				'Monitor "deploys" was stopped: more than 30 notices in an hour. Narrow what it prints before starting it again',
		});
		expect(monitorEnd({ ...base, exitCode: 4, how: "exited" }).summary).toBe(
			`Monitor "deploys"'s command exited with code 4`,
		);
	});

	test("a monitor whose command ended by itself says so, not that its time ran out", () => {
		const ended = monitorEnd({
			description: "deploys",
			exitCode: 0,
			how: "exited",
			lifeMs: 5 * 60_000,
			perHour: 30,
			outputFile: "f",
			output: "done",
		});
		expect(ended).toMatchObject({
			status: "completed",
			summary: 'Monitor "deploys" ended: its command finished',
		});
	});

	test("a monitor event keeps only its last lines and points to its output file for the rest", () => {
		const lines = Array.from({ length: 500 }, (_, i) => `line ${i + 1}`);
		const event = monitorEvent("logs", lines, "/jobs/s1/m1.log");
		expect(event.summary).toBe('Monitor "logs" saw 500 new lines');
		expect(event.outputFile).toBe("/jobs/s1/m1.log");
		expect(event.result).toStartWith(
			"(Only the end of what it printed; the rest is in its output file.)\nline 461\n",
		);
		expect(event.result).toEndWith("line 500");

		const wide = monitorEvent("logs", ["x".repeat(50_000)]);
		expect(wide.result?.length).toBeLessThan(9_000);
	});

	test("a monitor event that reached the box's line cap says it is not all, and where the rest is", () => {
		const lines = Array.from({ length: 20 }, (_, i) => `hit ${i + 1}`);
		const event = monitorEvent("logs", lines, "/jobs/s1/m1.log", 20);
		expect(event.summary).toBe('Monitor "logs" saw at least 20 new lines');
		expect(event.result).toStartWith(
			"(The first 20 lines of this window; any after them are only in its output file.)\nhit 1\n",
		);
		expect(monitorEvent("logs", ["one"], "f", 20).summary).toBe(
			'Monitor "logs" saw 1 new line',
		);
	});

	test("a job's output file is its log in the box", () => {
		expect(jobLogPath("/agent/.exec/jobs/", "s1", "j_1")).toBe(
			"/agent/.exec/jobs/s1/j_1.log",
		);
	});
});
