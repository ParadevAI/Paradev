import { codeRanges, within } from "./codeRanges";
import type { ReplyMetadata } from "./parseAgentReply";

type Match = ReplyMetadata | "hold" | null;

const directives = [
	{
		kind: "browser-complete",
		body: /^[ \t]*title[ \t]*=[ \t]*"((?:[^"\\\r\n]|\\.)*)"[ \t]*\}/,
	},
	{ kind: "archive-thread", body: /^[ \t]*\}/ },
] as const;

function readDirective(rest: string, streaming: boolean): Match {
	const lineEnd = rest.indexOf("\n");
	const raw = lineEnd === -1 ? rest : rest.slice(0, lineEnd).replace(/\r$/, "");
	const line = raw.trim();
	const partial = streaming && lineEnd === -1;
	for (const { kind, body } of directives) {
		const prefix = `::${kind}{`;
		if (partial && prefix.startsWith(line)) return "hold";
		if (!line.startsWith(prefix)) continue;
		const attributes = line.slice(prefix.length);
		const match = body.exec(attributes);
		if (!match) return partial ? "hold" : null;
		if (match[0] !== attributes) return null;
		if (kind === "browser-complete" && !match[1]?.trim()) return null;
		return { kind, raw };
	}
	return null;
}

const citationOpeners = ["<oai-mem-citation>", "[oai-mem-citation]"];
const citationEnd = "</oai-mem-citation>";
const entries = "<citation_entries>";

function readCitation(rest: string, streaming: boolean): Match {
	for (const opener of citationOpeners) {
		if (streaming && opener.startsWith(rest)) return "hold";
		if (!rest.startsWith(opener)) continue;
		const body = rest.slice(opener.length).trimStart();
		if (streaming && entries.startsWith(body)) return "hold";
		if (!body.startsWith(entries)) return null;
		const close = rest.indexOf(citationEnd);
		if (close === -1) return streaming ? "hold" : null;
		const raw = rest.slice(0, close + citationEnd.length);
		if (
			!raw.includes("</citation_entries>") ||
			citationOpeners.some((tag) => raw.includes(tag, opener.length))
		)
			return null;
		return { kind: "memory-citation", raw };
	}
	return null;
}

const widgetOpen = "\uE200genui\uE202";
const widgetClose = "\uE201";
const taskListLink = "<https://chatgpt.com/tasks>";
const automationListBody = /^\s*\{\s*"list_automations"\s*:\s*\{\s*\}\s*\}\s*$/;
const automationBody =
	/^\s*\{\s*"display_automation"\s*:\s*\{\s*"automation_id"\s*:\s*"Automation_[\w-]+"\s*\}\s*\}\s*$/;

function pendingAutomation(body: string): boolean {
	const compact = body.replace(/\s/g, "");
	const prefix = '{"display_automation":{"automation_id":"Automation_';
	return (
		'{"list_automations":{}}'.startsWith(compact) ||
		prefix.startsWith(compact) ||
		(compact.startsWith(prefix) &&
			/^[\w-]+(?:"\}{0,2})?$/.test(compact.slice(prefix.length)))
	);
}

function readAutomation(rest: string, streaming: boolean): Match {
	if (streaming && widgetOpen.startsWith(rest)) return "hold";
	if (!rest.startsWith(widgetOpen)) return null;
	const close = rest.indexOf(widgetClose, widgetOpen.length);
	if (close === -1)
		return streaming && pendingAutomation(rest.slice(widgetOpen.length))
			? "hold"
			: null;
	const body = rest.slice(widgetOpen.length, close);
	const raw = rest.slice(0, close + widgetClose.length);
	if (automationBody.test(body)) return { kind: "display-automation", raw };
	if (automationListBody.test(body)) return { kind: "list-automations", raw };
	return null;
}

function mayContainMetadata(text: string, streaming: boolean): boolean {
	if (text.includes("\uE200")) return true;
	if (text.includes("::") || text.includes("oai-mem-citation")) return true;
	if (!streaming) return false;
	if (text.endsWith(":")) return true;
	return citationOpeners.some((opener) => {
		const start = text.lastIndexOf(opener.charAt(0));
		return start >= 0 && opener.startsWith(text.slice(start));
	});
}

export function readCodexReply(
	text: string,
	streaming: boolean,
	metadata: ReplyMetadata[],
): string {
	if (!mayContainMetadata(text, streaming)) return text;

	const code = codeRanges(text, !streaming);
	const candidates = /^ {0,3}:|[<[\uE200]/gm;
	let visible = "";
	let from = 0;
	for (
		let match = candidates.exec(text);
		match;
		match = candidates.exec(text)
	) {
		const start = match.index;
		if (within(code, start)) continue;
		const rest = text.slice(start);
		let part: Match;
		if (match[0].endsWith(":")) part = readDirective(rest, streaming);
		else if (match[0] === "\uE200") part = readAutomation(rest, streaming);
		else part = readCitation(rest, streaming);
		if (!part) continue;
		const lineStart = text.lastIndexOf("\n", start) + 1;
		const before = text.slice(lineStart, start);
		if (/^(?: {4}| {0,3}\t)/.test(before)) continue;
		if (match[0] === "\uE200" && /^ {0,3}>/.test(before)) continue;
		visible += text.slice(from, start);
		if (part === "hold") return visible;
		metadata.push(part);
		from = start + part.raw.length;
		if (part.kind === "list-automations") {
			visible += taskListLink;
		} else if (start === lineStart) {
			if (text.startsWith("\r\n", from)) from += 2;
			else if (text[from] === "\n") from++;
		}
		candidates.lastIndex = from;
	}
	visible += text.slice(from);
	if (
		!streaming &&
		!visible.trim() &&
		metadata.some((part) => part.kind === "display-automation")
	)
		return taskListLink;
	return visible;
}
