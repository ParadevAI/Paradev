import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { VoiceToolName } from "@superset/shared/voice";

const DETAIL_CHARS = 300;

function field(args: unknown, key: string): string {
	if (typeof args !== "object" || args === null) return "";
	const value = (args as Record<string, unknown>)[key];
	if (typeof value !== "string") return "";
	const text = value.trim();
	return text.length > DETAIL_CHARS ? `${text.slice(0, DETAIL_CHARS)}…` : text;
}

export function describeWrite(
	name: VoiceToolName,
	args: unknown,
): { title: MessageDescriptor; detail: string } {
	const workspace = field(args, "workspace");
	switch (name) {
		case "send_message":
			return {
				title: msg({ message: `Send a message in ${workspace}?` }),
				detail: field(args, "text"),
			};
		case "start_agent":
			return {
				title: msg({ message: `Start an agent in ${workspace}?` }),
				detail: field(args, "prompt"),
			};
		case "stop_agent":
			return {
				title: msg({ message: `Stop an agent in ${workspace}?` }),
				detail: field(args, "session"),
			};
		case "create_workspace":
			return {
				title: msg({ message: "Create a workspace?" }),
				detail: field(args, "prompt"),
			};
		case "restart_workspace":
			return {
				title: msg({ message: `Restart ${workspace}?` }),
				detail: "",
			};
		case "create_task":
			return {
				title: msg({ message: "Create a task?" }),
				detail: field(args, "title"),
			};
		default:
			return {
				title: msg({ message: "Allow this voice action?" }),
				detail: "",
			};
	}
}
