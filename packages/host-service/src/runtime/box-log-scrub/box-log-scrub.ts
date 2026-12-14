/** Shorter values are ordinary words and numbers (`PORT=3000`, `true`), not secrets. */
const MIN_SECRET_LENGTH = 8;

const TOKEN_SHAPES: ReadonlyArray<[RegExp, string]> = [
	[
		/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
		"[redacted]",
	],
	[/\b([a-z][a-z0-9+.-]*:\/\/)[^\s@/]+@/gi, "$1[redacted]@"],
	[
		/(?<![A-Za-z0-9])((?:proxy-)?authorization|x-api-key|cookie)(["']?\s*[:=]\s*["']?)[^"'\s,}&]+(?:\s+[^"'\s,}&]+)?/gi,
		"$1$2[redacted]",
	],
	[
		/(?<![A-Za-z0-9])([A-Za-z0-9_-]*(?:pass|secret|token|api[_-]?key|private[_-]?key)[A-Za-z0-9_-]*|(?:[A-Za-z0-9_-]*[_-])?sig(?:nature)?)(["']?\s*[:=]\s*)(?:(")(?:[^"\\]|\\.)*(?=")|(')(?:[^'\\]|\\.)*(?=')|[^"'\s,}&]+)/gi,
		"$1$2$3$4[redacted]",
	],
	[/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, "$1 [redacted]"],
	[/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,})/g, "[redacted]"],
	[/\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}/g, "[redacted]"],
	[/\bsk-[\w-]{16,}/g, "[redacted]"],
	[/\bnpm_[A-Za-z0-9]{36}\b/g, "[redacted]"],
	[/\bAIza[\w-]{35}\b/g, "[redacted]"],
	[/\bxox[abposr]-[\w-]{10,}/g, "[redacted]"],
	[/\bAKIA[0-9A-Z]{16}\b/g, "[redacted]"],
	[/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, "[redacted]"],
];

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A redactor for one set of secret values: each value, raw, JSON-escaped,
 * URL-encoded or form-encoded, and every token shape becomes `[redacted]`.
 */
export function createBoxLogScrub(
	secrets: readonly string[],
): (text: string) => string {
	const forms = [
		...new Set(
			secrets
				.filter((secret) => secret.length >= MIN_SECRET_LENGTH)
				.flatMap((secret) => [
					secret,
					JSON.stringify(secret).slice(1, -1),
					encodeURIComponent(secret),
					new URLSearchParams({ v: secret }).toString().slice(2),
				]),
		),
	].sort((a, b) => b.length - a.length);
	const values = forms.length
		? new RegExp(forms.map(escapeRegExp).join("|"), "g")
		: null;
	return (text) =>
		TOKEN_SHAPES.reduce(
			(scrubbed, [shape, replacement]) => scrubbed.replace(shape, replacement),
			values ? text.replace(values, "[redacted]") : text,
		);
}

const NEVER_SENT = new Set([
	"stderr",
	"stdout",
	"output",
	"cmd",
	"spawnargs",
	"query",
	"params",
]);
const MESSAGE_LINE_CHARS = 200;
const MAX_DEPTH = 3;

function isQueryError(error: Error): boolean {
	return (
		error.name === "DrizzleQueryError" ||
		String(error.message).startsWith("Failed query") ||
		("query" in error && "params" in error)
	);
}

function isProcessError(error: Error): boolean {
	return "cmd" in error || "spawnargs" in error || "stderr" in error;
}

/**
 * An error as it may leave a box: its name, code, status, exit code and
 * signal, the first line of its message and its stack frames. A child
 * process error keeps no message, whose first line is the command line; a
 * query error keeps only its driver's code.
 */
function sendableError(error: Error): Error {
	const fields = error as unknown as Record<string, unknown>;
	const cause = error.cause as Record<string, unknown> | undefined;
	const query = isQueryError(error);
	const message =
		query || isProcessError(error)
			? ""
			: (String(error.message).split("\n")[0] ?? "").slice(
					0,
					MESSAGE_LINE_CHARS,
				);
	const sent = new Error(message);
	Object.defineProperty(sent, "name", { value: error.name });
	const frames = query
		? ""
		: (error.stack ?? "")
				.split("\n")
				.filter((line) => /^\s+at /.test(line))
				.join("\n");
	sent.stack = [`${error.name}${message ? `: ${message}` : ""}`, frames]
		.filter(Boolean)
		.join("\n");
	const extra = {
		code: query ? (cause?.code ?? fields.code) : fields.code,
		status: fields.status,
		exitCode: fields.exitCode,
		signal: fields.signal,
	};
	for (const [key, value] of Object.entries(extra)) {
		if (value !== undefined && value !== null && typeof value !== "object") {
			Object.assign(sent, { [key]: value });
		}
	}
	return sent;
}

/**
 * A console argument as it may leave a box: errors reduced, and every object
 * walked with its never-sent keys dropped. See `sendableError`.
 */
export function sendableLogArgument(value: unknown, depth = 0): unknown {
	if (value instanceof Error) return sendableError(value);
	if (typeof value !== "object" || value === null) return value;
	if (depth >= MAX_DEPTH) return "[Object]";
	if (Array.isArray(value)) {
		return value.map((item) => sendableLogArgument(item, depth + 1));
	}
	return Object.fromEntries(
		Object.entries(value)
			.filter(([key]) => !NEVER_SENT.has(key))
			.map(([key, item]) => [key, sendableLogArgument(item, depth + 1)]),
	);
}
