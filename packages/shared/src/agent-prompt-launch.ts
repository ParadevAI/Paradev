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

/** The shell the command text is typed into. */
export type ShellQuoting = "posix" | "cmd";

/** What cmd itself acts on while it reads a line, quote included. */
const CMD_METACHARACTERS = /[()%!^"<>&|]/g;

/**
 * One argument for cmd.exe. A single quote means nothing to cmd, so the POSIX
 * form arrives at the program split on its spaces.
 *
 * Two readers see this text, in order. cmd scans the line first and counts
 * every `"` as a change of quote state, knowing nothing of the backslash; the
 * CRT that turns the line into `argv` then reads a backslash as literal unless
 * it runs into a quote. Escaping for the CRT alone leaves `"` visible to cmd,
 * which ends the quoted run early and reads what follows as its own: a prompt
 * holding `a" & echo x & "b` runs `echo x`.
 *
 * So the CRT's escaping goes on first, and then every character cmd acts on,
 * the surrounding quotes included, is prefixed with `^`. cmd strips the `^`,
 * never enters a quoted run, and hands the CRT exactly the text it needs.
 *
 * A newline still ends the command: cmd has no line continuation inside an
 * argument.
 */
export function quoteCmdArg(value: string): string {
	const forCrt = value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1");
	return `"${forCrt}"`.replace(CMD_METACHARACTERS, "^$&");
}

function quoteCmdArgIfNeeded(value: string): string {
	return SAFE_SHELL_ARG.test(value) ? value : quoteCmdArg(value);
}

export function buildArgvCommand(
	argv: string[],
	quoting: ShellQuoting = "posix",
): string {
	const quote = quoting === "cmd" ? quoteCmdArgIfNeeded : quoteShellArg;
	return argv.map(quote).join(" ");
}

const SAFE_SHELL_TOKEN = /^[A-Za-z0-9_@%+=:,./~-]+$/;

/** `%` is left out: cmd expands `%NAME%` in a bare token. */
const SAFE_CMD_TOKEN = /^[A-Za-z0-9_@+=:,./~-]+$/;

export function quoteShellToken(
	value: string,
	quoting: ShellQuoting = "posix",
): string {
	if (quoting === "cmd") {
		if (value === "") return '""';
		return SAFE_CMD_TOKEN.test(value) ? value : quoteCmdArg(value);
	}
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
	return [command, ...args]
		.map((token) => quoteShellToken(token, quoting))
		.join(" ");
}

export function envOverlayPrefix(env: Record<string, string>): string {
	const assignments = Object.entries(env).map(
		([key, value]) => `${key}=${quoteSingleShell(value)}`,
	);
	return assignments.length > 0 ? `${assignments.join(" ")} ` : "";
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
}: {
	command: string;
	suffix?: string;
	transport: PromptTransport;
	prompt: string;
	randomId: string;
}): string {
	const prompt = sanitizePromptForPty(rawPrompt);
	const delimiter = resolveDelimiter(prompt, randomId);
	const fullCommand = joinCommand(command, suffix);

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
