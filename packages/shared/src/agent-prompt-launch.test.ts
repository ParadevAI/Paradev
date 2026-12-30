import { describe, expect, it } from "bun:test";
import {
	agentCommandText,
	buildArgvCommand,
	buildFishPromptCommandString,
	buildPowerShellLaunchScript,
	buildPromptCommandString,
	envOverlayPrefix,
	parsePromptHeredocCommand,
	sanitizePromptForPty,
} from "./agent-prompt-launch";

describe("sanitizePromptForPty", () => {
	it("strips C0 controls, DEL, and C1 controls at range boundaries", () => {
		expect(
			sanitizePromptForPty("a\x00b\x08c\x0bd\x0ce\x0ef\x1fg\x7fh\x80i\x9fj"),
		).toBe("abcdefghij");
	});

	it("removes ANSI CSI and OSC sequences whole, not just the lead byte", () => {
		expect(sanitizePromptForPty("fix \x1b[31mred\x1b[0m bug")).toBe(
			"fix red bug",
		);
		expect(sanitizePromptForPty("\x1b]0;title\x07before \x9b1mafter")).toBe(
			"before after",
		);
	});

	it("keeps text after an unterminated OSC, stripping only the lead byte", () => {
		expect(sanitizePromptForPty("hello \x1b]world more text")).toBe(
			"hello ]world more text",
		);
	});

	it("expands tabs to spaces so they can't fire shell completion", () => {
		expect(sanitizePromptForPty("if x:\n\treturn\tearly")).toBe(
			"if x:\n    return    early",
		);
	});

	it("keeps newlines and non-ASCII text", () => {
		expect(sanitizePromptForPty("line1\nline2 émoji 🎉 中文")).toBe(
			"line1\nline2 émoji 🎉 中文",
		);
	});

	it("normalizes CR variants to LF", () => {
		expect(sanitizePromptForPty("a\r\nb\rc\r\r\nd\r")).toBe("a\nb\nc\n\nd\n");
	});

	it("is idempotent", () => {
		const once = sanitizePromptForPty("x\x1b[31m\r\n\ty");
		expect(sanitizePromptForPty(once)).toBe(once);
	});

	it("returns an empty string for an all-control-character prompt", () => {
		expect(sanitizePromptForPty("\x1b\x07\x00")).toBe("");
	});
});

describe("buildPromptCommandString", () => {
	it("resolves heredoc delimiter collisions created by sanitization", () => {
		// The prompt only contains the delimiter after control chars are
		// stripped. If sanitization ever ran after delimiter resolution, this
		// prompt would terminate the heredoc early and the remainder would be
		// executed as shell input.
		const command = buildPromptCommandString({
			command: "amp",
			transport: "stdin",
			prompt: "SUPERSET_PROMPT\x07_1234\nrm -rf /",
			randomId: "1234",
		});

		expect(command).toBe(
			"amp <<'SUPERSET_PROMPT_1234_X'\nSUPERSET_PROMPT_1234\nrm -rf /\nSUPERSET_PROMPT_1234_X",
		);
	});

	// PowerShell has no heredoc and no `<` for a program's stdin, so a literal
	// piped in is what carries the newlines.
	it("pipes a literal for PowerShell on the stdin transport", () => {
		expect(
			buildPromptCommandString({
				command: "amp -x",
				transport: "stdin",
				prompt: "line one\nline two",
				randomId: "1234",
				quoting: "powershell",
			}),
		).toBe("'line one\nline two' | amp -x");
		// The prompt is data on both transports, including the code points that
		// would otherwise close the literal.
		for (const transport of ["stdin", "argv"] as const) {
			expect(
				buildPromptCommandString({
					command: "amp",
					transport,
					prompt: "don’t; Write-Output pwned; #",
					randomId: "1234",
					quoting: "powershell",
				}),
			).toContain("'don’’t; Write-Output pwned; #'");
		}
	});
});

describe("parsePromptHeredocCommand", () => {
	const trickyPrompt = "line 'one'\n$HOME `pwd` \"two\"\n\nlast";

	it("round-trips the argv transport, prompt bytes exact", () => {
		const built = buildPromptCommandString({
			command: "claude --model opus",
			suffix: "--verbose",
			transport: "argv",
			prompt: trickyPrompt,
			randomId: "abc123",
		});
		expect(parsePromptHeredocCommand(built)).toEqual({
			transport: "argv",
			command: "claude --model opus",
			prompt: trickyPrompt,
			suffix: "--verbose",
		});
	});

	it("round-trips the argv transport without a suffix", () => {
		const built = buildPromptCommandString({
			command: "claude",
			transport: "argv",
			prompt: trickyPrompt,
			randomId: "abc123",
		});
		expect(parsePromptHeredocCommand(built)).toEqual({
			transport: "argv",
			command: "claude",
			prompt: trickyPrompt,
			suffix: undefined,
		});
	});

	it("round-trips the stdin transport", () => {
		const built = buildPromptCommandString({
			command: "amp",
			suffix: "--dangerous",
			transport: "stdin",
			prompt: trickyPrompt,
			randomId: "abc123",
		});
		expect(parsePromptHeredocCommand(built)).toEqual({
			transport: "stdin",
			command: "amp --dangerous",
			prompt: trickyPrompt,
		});
	});

	it("round-trips a collision-extended delimiter (_X runs)", () => {
		const prompt = "SUPERSET_PROMPT_1234\nbody";
		const built = buildPromptCommandString({
			command: "amp",
			transport: "stdin",
			prompt,
			randomId: "1234",
		});
		expect(parsePromptHeredocCommand(built)?.prompt).toBe(prompt);
	});

	it("returns null for plain commands and foreign heredocs", () => {
		expect(parsePromptHeredocCommand("claude --resume abc")).toBeNull();
		expect(parsePromptHeredocCommand("cat <<'EOF'\nhello\nEOF")).toBeNull();
	});
});

describe("buildFishPromptCommandString", () => {
	it("argv transport reads the staged file via string collect and self-deletes", () => {
		expect(
			buildFishPromptCommandString({
				command: "claude",
				suffix: "--verbose",
				transport: "argv",
				promptFilePath: "/tmp/superset-launch-prompt-x.txt",
			}),
		).toBe(
			"claude (begin; cat '/tmp/superset-launch-prompt-x.txt'; command rm -f -- '/tmp/superset-launch-prompt-x.txt'; end | string collect --allow-empty) --verbose",
		);
	});

	it("stdin transport redirects the staged file and unlinks it after open", () => {
		expect(
			buildFishPromptCommandString({
				command: "amp --dangerous",
				transport: "stdin",
				promptFilePath: "/tmp/p.txt",
			}),
		).toBe(
			"begin; command rm -f -- '/tmp/p.txt'; amp --dangerous; end < '/tmp/p.txt'",
		);
	});
});

describe("buildArgvCommand", () => {
	it("leaves plain tokens bare and quotes anything a shell would expand", () => {
		expect(
			buildArgvCommand([
				"claude",
				"--model=opus",
				"",
				"~/x",
				"=ls",
				"%self",
				"a b",
				"$(id)",
				"`id`",
				"a;id",
			]),
		).toBe(
			"claude --model=opus '' '~/x' '=ls' '%self' 'a b' '$(id)' '`id`' 'a;id'",
		);
	});

	// The reason Windows launches are written for PowerShell at all: cmd ends
	// a command at the first newline, a PowerShell literal does not.
	it("quotes for PowerShell, where a literal may span lines", () => {
		expect(
			buildArgvCommand(["--model", "a prompt\nsecond line"], "powershell"),
		).toBe("'--model' 'a prompt\nsecond line'");
		expect(buildArgvCommand(["l'etat"], "powershell")).toBe("'l''etat'");
		// No whitespace and no quote: PowerShell hands this to the program
		// bare, so the CRT's backslash rule never applies to it.
		expect(buildArgvCommand(["C:\\tmp\\"], "powershell")).toBe("'C:\\tmp\\'");
		// Quoted by PowerShell, so a trailing backslash would escape the
		// closing quote instead.
		expect(buildArgvCommand(["C:\\tmp x\\"], "powershell")).toBe(
			"'C:\\tmp x\\\\'",
		);
	});

	// Windows PowerShell builds the child's command line itself and leaves an
	// embedded quote unescaped, which splits the argument there and hands the
	// rest of a prompt to the program as arguments of its own.
	it("pre-escapes a quote so a prompt stays one argument", () => {
		expect(buildArgvCommand(['a" & echo pwned & "b'], "powershell")).toBe(
			`'a\\" & echo pwned & \\"b'`,
		);
		// Nothing else needs hiding: a single-quoted literal expands nothing.
		for (const meta of ["&", "|", "<", ">", "(", ")", "$", "`", "%", "!"]) {
			expect(buildArgvCommand([`x${meta}y`], "powershell")).toBe(`'x${meta}y'`);
		}
	});

	// PowerShell closes a literal on four code points besides the ASCII
	// apostrophe. A prompt carrying one of them ends the literal, and what
	// follows runs as PowerShell code.
	it("doubles every code point that closes a PowerShell literal", () => {
		for (const quote of ["'", "\u2018", "\u2019", "\u201a", "\u201b"]) {
			expect(buildArgvCommand([`x${quote}y`], "powershell")).toBe(
				`'x${quote}${quote}y'`,
			);
		}
		// What a word processor writes for "don't", then a statement that runs
		// if the literal ends at the apostrophe.
		expect(
			buildArgvCommand(["don\u2019t; Write-Output pwned; #"], "powershell"),
		).toBe("'don\u2019\u2019t; Write-Output pwned; #'");
		// Prime, acute and grave look like quotes and close nothing.
		for (const other of ["\u2032", "\u00b4", "`"]) {
			expect(buildArgvCommand([`x${other}y`], "powershell")).toBe(
				`'x${other}y'`,
			);
		}
	});
});

describe("agentCommandText", () => {
	it("runs shell code as written and quotes a plain command and its args", () => {
		expect(agentCommandText("ccr code | tee log", [])).toBe(
			"ccr code | tee log",
		);
		expect(agentCommandText("/opt/My Agent/claude", [])).toBe(
			"'/opt/My Agent/claude'",
		);
		expect(agentCommandText("~/bin/claude", ["--model=opus", "a b"])).toBe(
			"~/bin/claude --model=opus 'a b'",
		);
	});

	// Without the call operator a quoted first token is a string to print.
	it("calls a quoted command for PowerShell", () => {
		expect(
			agentCommandText("C:\\Program Files\\claude.exe", ["a b"], "powershell"),
		).toBe("& 'C:\\Program Files\\claude.exe' 'a b'");
	});
});

describe("envOverlayPrefix", () => {
	it("prefixes one command in POSIX and runs statements in PowerShell", () => {
		expect(envOverlayPrefix({})).toBe("");
		expect(envOverlayPrefix({ A: "1", B: "a b" })).toBe("A='1' B='a b' ");
		expect(envOverlayPrefix({ A: "1", B: "a b" }, "powershell")).toBe(
			"$env:A='1'; $env:B='a b'; ",
		);
	});
});

describe("buildPowerShellLaunchScript", () => {
	// Windows PowerShell pipes to a native program in ASCII by default, which
	// turns every other character of a stdin-transport prompt into `?`.
	it("removes itself first, pipes UTF-8, and ends on the command's status", () => {
		expect(buildPowerShellLaunchScript("& 'claude' 'hi'")).toBe(
			[
				"Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue",
				"$OutputEncoding = New-Object System.Text.UTF8Encoding $false",
				"& 'claude' 'hi'",
				"if ($null -eq $LASTEXITCODE) { exit 0 }",
				"exit $LASTEXITCODE",
				"",
			].join("\n"),
		);
	});

	// `[Text.Encoding]::UTF8` carries a preamble, which would reach the program
	// as a byte-order mark ahead of the prompt.
	it("asks for UTF-8 without a byte-order mark", () => {
		expect(buildPowerShellLaunchScript("x")).toContain("UTF8Encoding $false");
		expect(buildPowerShellLaunchScript("x")).not.toContain(
			"[System.Text.Encoding]::UTF8",
		);
	});
});
