import { expect, test } from "bun:test";
import { rehomeClaudeLines } from "./rehomeClaudeLines";

test("moves Windows paths in both directions without rewriting discussion", () => {
	const from = { cwd: "C:\\My project", dir: "C:\\session" };
	const to = { cwd: "/new/é", dir: "/new/session" };
	const message =
		"I read C:\\session\\notes; later use C:\\other\\tool-results\\a.txt";
	const line = JSON.stringify({
		cwd: `${from.cwd}\\src`,
		file: `${from.dir}\\out`,
		message,
		output: "output saved to C:\\session\\id\\tool-results\\a.txt",
	});
	const result = rehomeClaudeLines(line, from, to);
	expect(JSON.parse(result)).toEqual({
		cwd: "/new/é/src",
		file: "/new/session/out",
		message,
		output: "output saved to /new/session/id/tool-results/a.txt",
	});
	expect(rehomeClaudeLines(result, to, from)).toBe(line);
});
