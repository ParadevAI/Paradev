export interface ChatSessionEnvelope {
	event: { type: string } & Record<string, unknown>;
}

type RequestDecision =
	| { type: "accept" | "accept_for_session" | "decline" | "cancel" }
	| { type: "option"; optionId: string }
	| { type: "form"; values: Record<string, string | string[]> };

type RequestDetail =
	| { type: "text"; text: string }
	| {
			type: "diff";
			path: string;
			oldText: string | null;
			newText: string;
			deleted?: boolean;
	  }
	| { type: "terminal"; command: string; output: string };

export interface ChatRequestField {
	id: string;
	title?: string;
	description?: string;
	input: "single" | "multi" | "text" | "number" | "integer" | "boolean";
	required?: boolean;
	options?: { value: string; label: string; description?: string }[];
}

export interface ApprovalRequestItem {
	id: string;
	parentItemId?: string;
	targetItemId: string | null;
	startedAtMs: number;
	title: string;
	detail?: RequestDetail[];
	reason?: string;
	options?: {
		optionId: string;
		label: string;
		kind?: "allow_once" | "allow_always" | "reject_once" | "reject_always";
	}[];
	form?: {
		message: string;
		fields: ChatRequestField[];
		nonBlocking?: boolean;
	};
	link?: { url: string };
	status: "pending" | "answered" | "stale";
	decision?: RequestDecision;
}

export interface RequestedToolCall {
	toolName: string;
	toolKind: string;
	title: string;
	rawInput?: unknown;
}

export interface ChatRequest {
	id: string;
	kind: "permission" | "question" | "sign_in";
	status: ApprovalRequestItem["status"];
	blocking: boolean;
	title: string;
	reason?: string;
	tool?: {
		name: string;
		kind: string;
		title: string;
		command?: string;
		input?: unknown;
	};
	detail: RequestDetail[];
	options: {
		id: string;
		label: string;
		kind?: NonNullable<ApprovalRequestItem["options"]>[number]["kind"];
	}[];
	fields: ChatRequestField[];
	link?: string;
	parentItemId?: string;
	requestedAtMs: number;
	decision?: RequestDecision;
}

function shellCommand(input: unknown): string | undefined {
	const command = (input as { command?: unknown } | null | undefined)?.command;
	if (typeof command === "string") return command;
	return Array.isArray(command) ? command.join(" ") : undefined;
}

export function chatRequest(
	item: ApprovalRequestItem,
	tool?: RequestedToolCall,
): ChatRequest {
	const command = shellCommand(tool?.rawInput);
	return {
		id: item.id,
		kind: item.link ? "sign_in" : item.form ? "question" : "permission",
		status: item.status,
		blocking: item.form?.nonBlocking !== true,
		title: item.title,
		...(item.reason ? { reason: item.reason } : {}),
		...(tool
			? {
					tool: {
						name: tool.toolName,
						kind: tool.toolKind,
						title: tool.title,
						...(command === undefined ? {} : { command }),
						...(tool.rawInput === undefined ? {} : { input: tool.rawInput }),
					},
				}
			: {}),
		detail: item.detail ?? [],
		options: (item.options ?? []).map(({ optionId, label, kind }) => ({
			id: optionId,
			label,
			...(kind ? { kind } : {}),
		})),
		fields: item.form?.fields ?? [],
		...(item.link ? { link: item.link.url } : {}),
		...(item.parentItemId ? { parentItemId: item.parentItemId } : {}),
		requestedAtMs: item.startedAtMs,
		...(item.decision ? { decision: item.decision } : {}),
	};
}

const HIDING_CHARS =
	/(?!\r?\n|\t)[\p{Cc}\u00ad\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/gu;
const MAX_DETAIL_LINES = 40;
const MAX_LINE_CHARS = 2000;
const SAFE_SHELL_ARG = /^[\w@%+=:,./-]+$/;

function escapedChar(char: string): string {
	return `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;
}

/** The agent writes this text, and it could hide part of a command from the person who approves it. */
function visible(text: string): string {
	return text.replace(HIDING_CHARS, escapedChar);
}

/** A line break in an agent's title, label or id could start a line that looks like ours. */
export function visibleLine(text: string): string {
	return visible(text).replace(/\r?\n/g, "\\n");
}

function capped(line: string): string {
	const left = line.length - MAX_LINE_CHARS;
	return left > 0
		? `${line.slice(0, MAX_LINE_CHARS)} … ${left} more character(s), see --json`
		: line;
}

export function shellArg(value: string): string {
	if (SAFE_SHELL_ARG.test(value)) return value;
	if (visibleLine(value) === value)
		return `'${value.replaceAll("'", "'\\''")}'`;
	const escaped = value
		.replace(/[\\']/g, "\\$&")
		.replace(HIDING_CHARS, escapedChar)
		.replace(/[\r\n]/g, escapedChar);
	return `$'${escaped}'`;
}

function indented(text: string): string[] {
	const lines = visible(text).split("\n");
	const shown = lines.slice(0, MAX_DETAIL_LINES);
	const left = lines.length - shown.length;
	return [
		...shown.map((line) => `    ${capped(line)}`),
		...(left > 0 ? [`    … ${left} more line(s), see --json`] : []),
	];
}

function detailLines(detail: RequestDetail): string[] {
	if (detail.type === "text") return indented(detail.text);
	if (detail.type === "terminal") return indented(detail.command);
	const prefixed = (sign: string, text: string | null) =>
		text ? text.split("\n").map((line) => `${sign} ${line}`) : [];
	return [
		`  ${detail.deleted ? "delete" : "edit"}: ${visibleLine(detail.path)}`,
		...indented(
			[...prefixed("-", detail.oldText), ...prefixed("+", detail.newText)].join(
				"\n",
			),
		),
	];
}

function fieldLines(field: ChatRequestField): string[] {
	const about = [field.title, field.description].filter(Boolean).join(": ");
	return [
		`  field ${visibleLine(field.id)} (${field.input}${field.required ? ", required" : ""})${about ? ` ${capped(visibleLine(about))}` : ""}`,
		...(field.options ?? []).map(
			(option) =>
				`    - ${visibleLine(option.label)}${option.value === option.label ? "" : ` [${visibleLine(option.value)}]`}${option.description ? `: ${visibleLine(option.description)}` : ""}`,
		),
	];
}

export function requestQuestions(
	fields: readonly ChatRequestField[],
): ChatRequestField[] {
	return fields.filter(
		(field) => !fields.some((other) => field.id === `${other.id}_custom`),
	);
}

export function chatDecisionText(
	decision: RequestDecision | undefined,
	request: Pick<ChatRequest, "options" | "fields">,
): string {
	switch (decision?.type) {
		case "accept":
			return "allowed";
		case "accept_for_session":
			return "allowed for the session";
		case "decline":
			return "declined";
		case "cancel":
			return "cancelled";
		case "option": {
			const chosen = request.options.find(
				(option) => option.id === decision.optionId,
			);
			return visibleLine(chosen?.label ?? decision.optionId);
		}
		case "form":
			return visibleLine(
				Object.entries(decision.values)
					.map(([id, value]) => {
						const options = request.fields.find(
							(field) => field.id === id,
						)?.options;
						const answers = [value]
							.flat()
							.map(
								(answer) =>
									options?.find((option) => option.value === answer)?.label ??
									answer,
							)
							.join(", ");
						return requestQuestions(request.fields).length > 1
							? `${id}: ${answers}`
							: answers;
					})
					.join("; "),
			);
		default:
			return "answered";
	}
}

export function chatRequestLines(request: ChatRequest): string[] {
	const head = `[request:${request.kind}]`;
	const title = capped(visibleLine(request.title));
	if (request.status === "answered")
		return [
			`${head} ${title} -> ${chatDecisionText(request.decision, request)}`,
		];
	if (request.status === "stale")
		return [`${head} ${title} -> closed without an answer`];
	const command = request.tool?.command;
	return [
		`${head} PENDING ${title}`,
		`  id: ${visibleLine(request.id)}`,
		...(request.tool ? [`  tool: ${visibleLine(request.tool.name)}`] : []),
		...(command ? ["  command:", ...indented(command)] : []),
		...(request.tool &&
		!command &&
		request.fields.length === 0 &&
		request.tool.input !== undefined
			? ["  input:", ...indented(JSON.stringify(request.tool.input, null, 2))]
			: []),
		...(request.reason
			? [`  reason: ${capped(visibleLine(request.reason))}`]
			: []),
		...request.detail
			.filter(
				(detail) =>
					detail.type !== "text" ||
					(detail.text !== command && detail.text !== request.link),
			)
			.flatMap(detailLines),
		...(request.link ? [`  link: ${visibleLine(request.link)}`] : []),
		...request.fields.flatMap(fieldLines),
		...(request.options.length ? ["  options:"] : []),
		...request.options.map(
			(option) =>
				`    - ${visibleLine(option.label)} [${visibleLine(option.id)}]${option.kind ? ` ${option.kind}` : ""}`,
		),
	];
}

interface ChatItem {
	id?: string;
	kind?: string;
	text?: string;
	title?: string;
	toolName?: string;
	status?: string;
	content?: Array<{ type?: string; text?: string; name?: string }>;
}

type ToolCalls = ReadonlyMap<string, RequestedToolCall>;

function envelopeLine(
	envelope: ChatSessionEnvelope,
	toolCalls: ToolCalls,
): string | null {
	const event = envelope.event;
	if (event.type === "session") {
		const session = event.session as
			| { status?: string; harness?: string }
			| undefined;
		return `[session] ${session?.harness ?? "agent"}: ${session?.status ?? "unknown"}`;
	}
	if (event.type === "turn") {
		const turn = event.turn as { id?: string; status?: string } | undefined;
		return `[turn ${turn?.id ?? ""}] ${turn?.status ?? "unknown"}`.trim();
	}
	if (event.type !== "item") return null;
	const item = event.item as ChatItem | undefined;
	if (!item) return null;
	if (item.kind === "approval_request") {
		const request = event.item as ApprovalRequestItem;
		return chatRequestLines(
			chatRequest(request, toolCalls.get(request.targetItemId ?? "")),
		).join("\n");
	}
	if (item.kind === "user_message") {
		const parts = (item.content ?? [])
			.map((part) =>
				part.type === "text"
					? part.text
					: part.name
						? `[attachment: ${part.name}]`
						: "",
			)
			.filter(Boolean);
		return `[user] ${parts.join(" ")}`.trim();
	}
	if (item.kind === "agent_message") return `[agent] ${item.text ?? ""}`.trim();
	if (item.kind === "tool_call") {
		return `[tool:${item.toolName ?? "call"}] ${item.title ?? ""} (${item.status ?? "running"})`.trim();
	}
	if (item.kind === "reasoning" && item.text) return `[reasoning] ${item.text}`;
	return `[item:${item.kind ?? "unknown"}]`;
}

/** Only a real request may start a line the way a request does. */
function withoutRequestLines(text: string): string {
	return visible(text).replace(/^\[request:/gm, "\\[request:");
}

/** A streamed item is journaled once per update; its last version takes its first place. */
export function chatSessionLines(
	envelopes: readonly ChatSessionEnvelope[],
): string[] {
	const lines: string[] = [];
	const itemIndex = new Map<string, number>();
	const toolCalls = new Map<string, RequestedToolCall>();
	const turnLines = new Set<string>();
	let lastSessionLine: string | null = null;
	for (const envelope of envelopes) {
		const item = envelope.event.item as ChatItem | undefined;
		if (envelope.event.type === "item" && item?.kind === "tool_call" && item.id)
			toolCalls.set(item.id, item as RequestedToolCall);
		const text = envelopeLine(envelope, toolCalls);
		if (!text) continue;
		const line =
			item?.kind === "approval_request" ? text : withoutRequestLines(text);
		const { type } = envelope.event;
		if (type === "turn") {
			if (turnLines.has(line)) continue;
			turnLines.add(line);
		}
		if (type === "session") {
			if (line === lastSessionLine) continue;
			lastSessionLine = line;
		}
		const itemId = (envelope.event.item as { id?: string } | undefined)?.id;
		if (type === "item" && itemId) {
			const index = itemIndex.get(itemId);
			if (index !== undefined) {
				lines[index] = line;
				continue;
			}
			itemIndex.set(itemId, lines.length);
		}
		lines.push(line);
	}
	return lines;
}

const CHAT_READ_EVENTS = 200;

export async function readChatTerminalText({
	terminalId,
	maxLines,
	listBindings,
	readSession,
}: {
	terminalId: string;
	maxLines?: number;
	listBindings: () => Promise<
		ReadonlyArray<{ terminalId: string; chatSessionId?: string | null }>
	>;
	readSession: (
		chatSessionId: string,
		limit: number,
	) => Promise<
		| { ok: true; envelopes: readonly ChatSessionEnvelope[] }
		| { ok: false; reset: string }
	>;
}): Promise<{
	terminalId: string;
	chatSessionId: string;
	text: string;
} | null> {
	const bindings = await listBindings().catch(() => []);
	const chatSessionId = bindings.find(
		(binding) => binding.terminalId === terminalId,
	)?.chatSessionId;
	if (!chatSessionId) return null;
	const page = await readSession(chatSessionId, CHAT_READ_EVENTS);
	if (!page.ok) {
		throw new Error(
			`Chat session ${chatSessionId} cannot be read: ${page.reset}`,
		);
	}
	const lines = chatSessionLines(page.envelopes).flatMap((line) =>
		line.split("\n"),
	);
	return {
		terminalId,
		chatSessionId,
		text: (maxLines && maxLines > 0 ? lines.slice(-maxLines) : lines).join(
			"\n",
		),
	};
}
