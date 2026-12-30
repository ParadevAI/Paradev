import type { Item, ToolCall, ToolContent } from "@superset/chat/protocol";

/** Claude Code keeps an MCP result inline up to this many characters. */
export const TOOL_OUTPUT_LIMIT = 50_000;

const MARKER_ROOM = 40;
const CONTENT_MARKER = "\n…[the middle of this result is cut]…\n";

/** A plain slice keeps the whole original string in memory. */
function detached(text: string): string {
	return new TextDecoder().decode(new TextEncoder().encode(text));
}

function cutText(text: string, limit: number): string {
	if (text.length <= limit) return text;
	if (limit <= MARKER_ROOM) return "…";
	const half = Math.floor((limit - MARKER_ROOM) / 2);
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
		.map(([key, value]) => ({
			key,
			value,
			size: key.length + 4 + sizeOf(value, limit),
		}))
		.sort((a, b) => a.size - b.size);
	const fitted = new Map<string, unknown>();
	let left = limit;
	for (const { key, value } of bySize) {
		const room = left - key.length - 4;
		if (room <= 0) break;
		const next = fit(value, room);
		fitted.set(key, next);
		left = room - sizeOf(next, room);
	}
	const kept = Object.keys(record)
		.filter((key) => fitted.has(key))
		.map((key) => [key, fitted.get(key)]);
	const cut = bySize.length - kept.length;
	if (cut > 0) kept.push(["…", `[${cut} fields cut]`]);
	return Object.fromEntries(kept);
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

function partText(part: ToolContent): string {
	if (part.type === "diff") return "";
	return part.type === "text" ? part.text : part.output;
}

/**
 * Keeps the start and the end of all the text together. A result that arrives
 * in chunks goes through here with each chunk, and its newest text must stay.
 */
export function limitToolContent(content: ToolContent[]): ToolContent[] {
	const total = content.reduce((sum, part) => sum + partText(part).length, 0);
	if (total <= TOOL_OUTPUT_LIMIT) return content;
	const cutFrom = Math.floor((TOOL_OUTPUT_LIMIT - CONTENT_MARKER.length) / 2);
	const cutTo = total - cutFrom;

	const limited: ToolContent[] = [];
	let end = 0;
	for (const part of content) {
		const text = partText(part);
		const start = end;
		end += text.length;
		if (part.type === "diff" || end <= cutFrom || start >= cutTo) {
			limited.push(part);
			continue;
		}
		const head = text.slice(0, Math.max(0, cutFrom - start));
		const marker = start <= cutFrom ? CONTENT_MARKER : "";
		const tail = text.slice(Math.max(0, cutTo - start));
		const cut = detached(head + marker + tail);
		if (!cut) continue;
		limited.push(
			part.type === "text"
				? { ...part, text: cut }
				: { ...part, output: cut, truncated: true },
		);
	}
	return limited;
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
