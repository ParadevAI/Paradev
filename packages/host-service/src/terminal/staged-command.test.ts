import { describe, expect, it } from "bun:test";
import { stagedCommandFor } from "./staged-command";

const BASE = "/tmp/superset-launch-abc";
const WIN_BASE = "C:\\Temp\\superset-launch-abc";

describe("stagedCommandFor", () => {
	it("sources a POSIX shell's script, which deletes itself first", () => {
		const staged = stagedCommandFor("zsh", BASE, "claude 'hi'");
		expect(staged.scriptPath).toBe(`${BASE}.sh`);
		expect(staged.typedLine).toBe(`. '${BASE}.sh'`);
		expect(staged.body).toBe(`command rm -f -- '${BASE}.sh'\nclaude 'hi'\n`);
	});

	it("uses fish's own source keyword", () => {
		expect(stagedCommandFor("fish", BASE, "claude").typedLine).toBe(
			`source '${BASE}.sh'`,
		);
	});

	// `.` is not a cmd builtin: typing it reports "'.' is not recognized" and
	// the launch is lost.
	it("calls a batch file for cmd, which deletes itself last", () => {
		const staged = stagedCommandFor("cmd.exe", WIN_BASE, "powershell -File x");
		expect(staged.scriptPath).toBe(`${WIN_BASE}.cmd`);
		expect(staged.typedLine).toBe(`call "${WIN_BASE}.cmd"`);
		expect(staged.body).toBe(
			'powershell -File x\n@(goto) 2>nul & del "%~f0"\n',
		);
	});

	it("reads the shell name whatever its case, with or without .exe", () => {
		for (const name of ["cmd", "CMD.EXE", "Cmd.exe"]) {
			expect(stagedCommandFor(name, WIN_BASE, "x").scriptPath).toBe(
				`${WIN_BASE}.cmd`,
			);
		}
	});
});
