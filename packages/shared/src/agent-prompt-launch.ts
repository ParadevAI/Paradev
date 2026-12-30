import { parse } from "shell-quote";

/**
 * Prompt transports define the small set of ways a CLI can receive prompt
 * payloads. Keep this enum intentionally small and add a new transport only
 * when a real agent requires it. Avoid arbitrary per-agent shell templates.
 */
export const PROMPT_TRANSPORTS = ["argv", "stdin"] as const;

export type PromptTransport = (typeof PROMPT_TRANSPORTS)[number];

/**
 * Sanitize a prompt destined for a PTY. Launch commands are written to the
 * shell as if typed, so prompt bytes hit the line editor as keystrokes:
 * ESC/C1 sequences fire keybindings, a lone CR submits the line early, and a
 * tab triggers completion. Normalizes CRLF/CR to LF, removes ANSI CSI/OSC
 * sequences whole (so their printable payload doesn't survive as garbage),
 * strips remaining control characters, and expands tabs to four spaces.
 * Keeps newlines.
 */
export function sanitizePromptForPty(prompt: string): string {
	return (
		prompt
			.replace(/\r\n?/g, "\n")
			// biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control chars intentionally
			.replace(/(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]/g, "")
			// Terminator is required: an unterminated OSC must not swallow the
			// rest of the line — its lead byte falls through to the strip below.
			// biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control chars intentionally
			.replace(/(?:\x1b\]|\x9d)[^\x07\x1b\x9c\n]*(?:\x07|\x1b\\|\x9c)/g, "")
			// biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control chars intentionally
			.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, "")
			.replaceAll("\t", "    ")
	);
}

function resolveDelimiter(prompt: string, randomId: string): string {
	let delimiter = `SUPERSET_PROMPT_${randomId.replaceAll("-", "")}`;
	while (prompt.includes(delimiter)) {
		delimiter = `${delimiter}_X`;
	}
	return delimiter;
}

export function quoteSingleShell(value: string): string {
	return `'${value.replaceAll("'", "'\\''")}'`;
}

// Stricter than SAFE_SHELL_TOKEN: a prompt or session id must never expand,
// and zsh expands a leading `~`, `%` (job specs) or `=` (EQUALS).
const SAFE_SHELL_ARG = /^[A-Za-z0-9_@+:,./-][A-Za-z0-9_@+=:,./-]*$/;

function quoteShellArg(value: string): string {
	return SAFE_SHELL_ARG.test(value) ? value : quoteSingleShell(value);
}

/**
 * The language a launch command is written in. Windows gets PowerShell rather
 * than cmd: cmd ends a command at the first newline and has no continuation
 * inside an argument, so a multi-line prompt cannot be an argument there at
 * all. The PowerShell form is staged as a script and never typed.
 */
export type ShellQuoting = "posix" | "powershell";

/**
 * Escaping for the C runtime that turns a Windows command line back into
 * `argv`. It reads a backslash as literal unless a quote follows it, so the
 * run before a quote is doubled, the quote escaped, and a trailing run
 * doubled so it cannot escape the closing quote instead.
 */
function escapeForCrt(value: string): string {
	return value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1");
}

/**
 * Every code point PowerShell closes a single-quoted literal on, not only the
 * ASCII apostrophe (verified on 5.1.26100). A prompt pasted from a word
 * processor or a browser carries U+2019 for an apostrophe, which would end the
 * literal and run the rest of the prompt as PowerShell code. Doubling escapes
 * each of them.
 */
const POWERSHELL_SINGLE_QUOTES = /['\u2018\u2019\u201a\u201b]/g;

/**
 * A PowerShell single-quoted literal. It may span lines, which is the whole
 * reason a Windows launch is written for PowerShell: cmd ends a command at the
 * first newline, so a multi-line prompt cannot be an argument there at all.
 */
export function quotePowerShellLiteral(value: string): string {
	return `'${value.replace(POWERSHELL_SINGLE_QUOTES, "$&$&")}'`;
}

/**
 * One argument for a native program called from PowerShell. Windows
 * PowerShell builds the child's command line itself and leaves an embedded
 * `"` unescaped, so `a"b` reaches the program as `ab` (verified on 5.1.26100);
 * pre-escaping for the CRT is what survives. It wraps an argument in quotes
 * when the value holds a quote or whitespace, and only then — so the
 * pre-escaping is applied in exactly that case and never lands on a value
 * PowerShell passes bare.
 */
function quotePowerShellArg(value: string): string {
	return quotePowerShellLiteral(
		/[\s"]/.test(value) ? escapeForCrt(value) : value,
	);
}

export function buildArgvCommand(
	argv: string[],
	quoting: ShellQuoting = "posix",
): string {
	const quote = quoting === "powershell" ? quotePowerShellArg : quoteShellArg;
	return argv.map(quote).join(" ");
}

const SAFE_SHELL_TOKEN = /^[A-Za-z0-9_@%+=:,./~-]+$/;

export function quoteShellToken(
	value: string,
	quoting: ShellQuoting = "posix",
): string {
	if (quoting === "powershell") return quotePowerShellArg(value);
	if (value === "") return "''";
	if (SAFE_SHELL_TOKEN.test(value)) return value;
	return quoteSingleShell(value);
}

export function hasShellSyntax(commandText: string): boolean {
	return parse(commandText).some((token) => typeof token !== "string");
}

// The agent settings store a command with shell syntax whole, with no args,
// as shell code to run as written.
export function agentCommandText(
	command: string,
	args: string[],
	quoting: ShellQuoting = "posix",
): string {
	if (args.length === 0 && hasShellSyntax(command)) return command;
	if (quoting === "powershell") {
		// The call operator is what makes a quoted first token a command to run
		// rather than a string to print.
		return [
			`& ${quotePowerShellLiteral(command)}`,
			...args.map((arg) => quoteShellToken(arg, quoting)),
		].join(" ");
	}
	return [command, ...args]
		.map((token) => quoteShellToken(token, quoting))
		.join(" ");
}

/**
 * PowerShell has no per-command environment prefix, so the overlay becomes
 * statements that run first. Equivalent here because the only thing that
 * carries such an overlay is a staged one-shot launch script.
 */
export function envOverlayPrefix(
	env: Record<string, string>,
	quoting: "posix" | "powershell" = "posix",
): string {
	const assignments = Object.entries(env).map(([key, value]) =>
		quoting === "powershell"
			? `$env:${key}=${quotePowerShellLiteral(value)};`
			: `${key}=${quoteSingleShell(value)}`,
	);
	return assignments.length > 0 ? `${assignments.join(" ")} ` : "";
}

/**
 * Windows PowerShell encodes what it pipes to a native program with
 * `$OutputEncoding`, which defaults to ASCII and turns every other character
 * into `?` (verified on 5.1.26100). The file's byte-order mark decides only how
 * the script itself is read, so a stdin-transport prompt needs this as well.
 * `UTF8Encoding $false` rather than `[Text.Encoding]::UTF8`, whose preamble
 * would put a byte-order mark on the program's stdin.
 */
const POWERSHELL_UTF8_STDIN =
	"$OutputEncoding = New-Object System.Text.UTF8Encoding $false";

/**
 * A one-shot PowerShell script for a launch that cannot be typed. It removes
 * itself before running anything — PowerShell parses the whole file before the
 * first statement, so prompt bytes never outlive the launch — and ends on the
 * launched program's status so a `&&` chain around it still short-circuits.
 */
export function buildPowerShellLaunchScript(commandText: string): string {
	return [
		"Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue",
		POWERSHELL_UTF8_STDIN,
		commandText,
		"if ($null -eq $LASTEXITCODE) { exit 0 }",
		"exit $LASTEXITCODE",
		"",
	].join("\n");
}

function joinCommand(command: string, suffix?: string): string {
	return suffix ? `${command} ${suffix}` : command;
}

export function buildPromptCommandString({
	command,
	suffix,
	transport,
	prompt: rawPrompt,
	randomId,
	quoting = "posix",
}: {
	command: string;
	suffix?: string;
	transport: PromptTransport;
	prompt: string;
	randomId: string;
	quoting?: ShellQuoting;
}): string {
	const prompt = sanitizePromptForPty(rawPrompt);
	const delimiter = resolveDelimiter(prompt, randomId);
	const fullCommand = joinCommand(command, suffix);

	// Both heredoc forms below are bash syntax. PowerShell has no heredoc and
	// no `<` operator for a program's stdin, so a literal piped into the
	// command is the equivalent that carries the newlines.
	if (quoting === "powershell") {
		if (transport === "stdin") {
			return `${quotePowerShellLiteral(prompt)} | ${fullCommand}`;
		}
		return `${command} ${quoteShellToken(prompt, "powershell")}${suffix ? ` ${suffix}` : ""}`;
	}

	if (transport === "stdin") {
		return `${fullCommand} <<'${delimiter}'\n${prompt}\n${delimiter}`;
	}

	return `${command} "$(cat <<'${delimiter}'\n${prompt}\n${delimiter}\n)"${suffix ? ` ${suffix}` : ""}`;
}

/**
 * Parsed shape of a heredoc prompt command produced by
 * buildPromptCommandString. Both heredoc forms are bash/zsh-only — fish has
 * no heredocs, so typing one into a fish session dies at parse ("Expected a
 * string, but found a redirection", #4705). The host rewrites such commands
 * at launch time when the shell is fish; the parser lives next to the builder
 * so the two can't drift apart.
 */
export interface ParsedPromptHeredocCommand {
	transport: PromptTransport;
	/** For argv: the program + args before the payload. For stdin: the full command. */
	command: string;
	/** Exact prompt bytes carried by the heredoc body. */
	prompt: string;
	/** argv-transport trailing suffix (without its leading space), or undefined. */
	suffix?: string;
}

// The delimiter is SUPERSET_PROMPT_<hex uuid> plus optional _X de-collision
// runs — never present in the prompt body (resolveDelimiter guarantees it),
// so the backreference match is unambiguous.
const ARGV_HEREDOC_PATTERN =
	/^([\s\S]+?) "\$\(cat <<'(SUPERSET_PROMPT_[A-Za-z0-9_]+)'\n([\s\S]*)\n\2\n\)"([^\n]*)$/;
const STDIN_HEREDOC_PATTERN =
	/^([\s\S]+?) <<'(SUPERSET_PROMPT_[A-Za-z0-9_]+)'\n([\s\S]*)\n\2$/;

export function parsePromptHeredocCommand(
	commandText: string,
): ParsedPromptHeredocCommand | null {
	const argv = ARGV_HEREDOC_PATTERN.exec(commandText);
	if (argv) {
		const [, command, , prompt, rawSuffix] = argv;
		if (command === undefined || prompt === undefined) return null;
		const suffix = rawSuffix?.replace(/^ /, "");
		return {
			transport: "argv",
			command,
			prompt,
			suffix: suffix || undefined,
		};
	}
	const stdin = STDIN_HEREDOC_PATTERN.exec(commandText);
	if (stdin) {
		const [, command, , prompt] = stdin;
		if (command === undefined || prompt === undefined) return null;
		return { transport: "stdin", command, prompt };
	}
	return null;
}

/**
 * fish equivalent of buildPromptCommandString for a prompt already staged to
 * disk. `(cat file | string collect)` is fish's documented way to read a file
 * into a single argument with internal newlines preserved; like bash's
 * `"$()"`, trailing newlines are trimmed, and --allow-empty keeps the arity
 * identical (one argument even when the file is empty). Each form deletes the
 * staged file the moment it has been read (argv) or opened (stdin — the
 * begin-block redirection opens the fd before the rm runs, plain unix
 * unlink semantics), so the prompt bytes never outlive the launch.
 * promptFilePath must not contain backslashes (fish single-quote escaping
 * differs from POSIX there); staged tmp-dir paths satisfy this.
 */
export function buildFishPromptCommandString({
	command,
	suffix,
	transport,
	promptFilePath,
}: {
	command: string;
	suffix?: string;
	transport: PromptTransport;
	promptFilePath: string;
}): string {
	const quotedPath = quoteSingleShell(promptFilePath);
	if (transport === "stdin") {
		return `begin; command rm -f -- ${quotedPath}; ${joinCommand(command, suffix)}; end < ${quotedPath}`;
	}
	return `${command} (begin; cat ${quotedPath}; command rm -f -- ${quotedPath}; end | string collect --allow-empty)${suffix ? ` ${suffix}` : ""}`;
}

export function buildPromptFileCommandString({
	command,
	suffix,
	transport,
	filePath,
}: {
	command: string;
	suffix?: string;
	transport: PromptTransport;
	filePath: string;
}): string {
	const quotedPath = quoteSingleShell(filePath);
	const fullCommand = joinCommand(command, suffix);

	if (transport === "stdin") {
		return `${fullCommand} < ${quotedPath}`;
	}

	return `${command} "$(cat ${quotedPath})"${suffix ? ` ${suffix}` : ""}`;
}
