import type { Item, ToolCall, ToolContent } from "@superset/chat/protocol";

/** Claude Code keeps an MCP result inline up to this many characters. */
export const TOOL_OUTPUT_LIMIT = 50_000;

const MARKER_ROOM = 40;

/** A plain slice keeps the whole original string in memory. */
function detached(text: string): string {
	return new TextDecoder().decode(new TextEncoder().encode(text));
}

function cutText(text: string, limit: number): string {
	if (text.length <= limit) return text;
	const half = Math.max(0, Math.floor((limit - MARKER_ROOM) / 2));
	const head = detached(text.slice(0, half));
	const tail = detached(text.slice(text.length - half));
	return `${head}\n…[${text.length - 2 * half} characters cut]…\n${tail}`;
}

/** About the length as JSON. Stops counting once it is past `limit`. */
function sizeOf(value: unknown, limit: number): number {
	if (typeof value === "string") return value.length + 2;
	if (value === null || typeof value !== "object") return 8;
	let size = 2;
	if (Array.isArray(value)) {
		for (const child of value) {
			size += sizeOf(child, limit - size) + 1;
			if (size > limit) break;
		}
		return size;
	}
	for (const key in value) {
		const child = (value as Record<string, unknown>)[key];
		size += key.length + 4 + sizeOf(child, limit - size);
		if (size > limit) break;
	}
	return size;
}

function fitArray(values: unknown[], limit: number): unknown[] {
	const kept: unknown[] = [];
	let left = limit;
	for (const value of values) {
		if (left <= 0) break;
		const fitted = fit(value, left);
		kept.push(fitted);
		left -= sizeOf(fitted, left) + 1;
	}
	const cut = values.length - kept.length;
	return cut > 0 ? [...kept, `…[${cut} items cut]…`] : kept;
}

/** Small fields first, so an error flag or auth tag survives next to a large body. */
function fitRecord(
	record: Record<string, unknown>,
	limit: number,
): Record<string, unknown> {
	const bySize = Object.entries(record)
		.map(([key, value]) => ({ key, value, size: sizeOf(value, limit) }))
		.sort((a, b) => a.size - b.size);
	const fitted = new Map<string, unknown>();
	let left = limit;
	for (const { key, value } of bySize) {
		if (left <= 0) break;
		const next = fit(value, left);
		fitted.set(key, next);
		left -= key.length + sizeOf(next, left) + 4;
	}
	return Object.fromEntries(
		Object.keys(record)
			.filter((key) => fitted.has(key))
			.map((key) => [key, fitted.get(key)]),
	);
}

function fit(value: unknown, limit: number): unknown {
	if (typeof value === "string") return cutText(value, limit);
	if (value === null || typeof value !== "object") return value;
	if (sizeOf(value, limit) <= limit) return value;
	return Array.isArray(value)
		? fitArray(value, limit)
		: fitRecord(value as Record<string, unknown>, limit);
}

export function limitToolOutput(raw: unknown): unknown {
	return fit(raw, TOOL_OUTPUT_LIMIT);
}

export function limitToolContent(content: ToolContent[]): ToolContent[] {
	let left = TOOL_OUTPUT_LIMIT;
	let changed = false;
	const limited = content.map((part): ToolContent => {
		if (part.type === "diff") return part;
		const text = part.type === "text" ? part.text : part.output;
		const cut = cutText(text, Math.max(left, 0));
		left -= cut.length;
		if (cut === text) return part;
		changed = true;
		return part.type === "text"
			? { ...part, text: cut }
			: { ...part, output: cut, truncated: true };
	});
	return changed ? limited : content;
}

/** Chats stored before the limit hold whole results. */
export function limitItemOutput(item: Item): Item {
	if (item.kind !== "tool_call") return item;
	const call = item as ToolCall;
	const content = limitToolContent(call.content);
	const rawOutput = limitToolOutput(call.rawOutput);
	if (content === call.content && rawOutput === call.rawOutput) return call;
	return { ...call, content, rawOutput };
}
