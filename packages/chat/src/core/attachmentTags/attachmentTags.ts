import {
	LEGACY_WORKSPACE_ATTACHMENTS_DIR,
	WORKSPACE_ATTACHMENTS_DIR,
} from "@superset/shared/workspace-attachments";
import { z } from "zod";
import { parsePastedText } from "../pastedText/pastedText";
import { splitQuotedReplies } from "../quotedReplies/quotedReplies";

export type AttachmentTag = { path: string; type: string; name?: string };

const TAG =
	/<attachment path="([^"]+)"(?: type="([^"]*)")?(?: name="([^"]*)")? \/>/g;
const SAFE_TYPE = /^[\w.+-]+\/[\w.+-]+$/;
const SAFE_NAME = /^[A-Za-z0-9._-]+$/;
const MAX_NAME_LENGTH = 255;

const ESCAPES: Record<string, string> = {
	"&": "&amp;",
	'"': "&quot;",
	"<": "&lt;",
	">": "&gt;",
};
const UNESCAPES: Record<string, string> = {
	amp: "&",
	quot: '"',
	lt: "<",
	gt: ">",
};

function escapeAttribute(value: string): string {
	return value.replace(/[&"<>]/g, (char) => ESCAPES[char] ?? char);
}

function unescapeAttribute(value: string): string {
	return value.replace(
		/&(amp|quot|lt|gt);/g,
		(match, entity: string) => UNESCAPES[entity] ?? match,
	);
}

function baseName(path: string): string {
	return path.split("/").pop() ?? path;
}

function isWorkspaceAttachmentPath(path: string): boolean {
	const prefix = [WORKSPACE_ATTACHMENTS_DIR, LEGACY_WORKSPACE_ATTACHMENTS_DIR]
		.map((dir) => `${dir}/`)
		.find((dir) => path.startsWith(dir));
	if (!prefix) return false;
	const name = path.slice(prefix.length);
	return SAFE_NAME.test(name) && name !== "." && name !== "..";
}

/** The name the user attached; tags written before names were kept fall back to the file on disk. */
export function attachmentDisplayName(tag: AttachmentTag): string {
	return tag.name || baseName(tag.path);
}

export function formatAttachmentTag({
	path,
	type,
	name,
}: AttachmentTag): string {
	const attributes = [`path="${path}"`];
	if (SAFE_TYPE.test(type)) attributes.push(`type="${type}"`);
	const cleanName = name
		?.replace(/\p{Cc}/gu, "")
		.trim()
		.slice(0, MAX_NAME_LENGTH);
	if (cleanName && cleanName !== baseName(path)) {
		attributes.push(`name="${escapeAttribute(cleanName)}"`);
	}
	return `<attachment ${attributes.join(" ")} />`;
}

type AutomationTrigger = { prefix: string; id: string | undefined };

const automationId = z.uuid();

function readAutomationTrigger(message: string): AutomationTrigger | undefined {
	const match =
		/^<automation_trigger_info>\r?\n([\s\S]*?)\r?\n<\/automation_trigger_info>(?:\r?\n<timestamp>[^<\r\n]+<\/timestamp>)?(?:(?:\r?\n)+|$)/.exec(
			message,
		);
	if (!match?.[1]) return;
	try {
		const info = JSON.parse(match[1]);
		if (typeof info?.automationId !== "string" || !info.triggerContext) return;
		return {
			prefix: match[0],
			id: automationId.safeParse(info.automationId).data,
		};
	} catch {
		return;
	}
}

export function parseAttachmentTags(message: string): {
	automation?: AutomationTrigger;
	text: string;
	attachments: AttachmentTag[];
	pastedTexts: string[];
	quotes: string[];
} {
	const automation = readAutomationTrigger(message);
	const quoted = splitQuotedReplies(
		message.slice(automation?.prefix.length ?? 0),
	);
	const { text, pastes } = parsePastedText(quoted.text);
	const attachments: AttachmentTag[] = [];
	const rest = text.replace(
		TAG,
		(match: string, path: string, type?: string, name?: string) => {
			if (!isWorkspaceAttachmentPath(path)) return match;
			attachments.push({
				path,
				type: type ?? "",
				...(name ? { name: unescapeAttribute(name) } : {}),
			});
			return "";
		},
	);
	return {
		...(automation && { automation }),
		text: rest.trim(),
		attachments,
		pastedTexts: pastes,
		quotes: quoted.quotes,
	};
}
