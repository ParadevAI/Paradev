import type { AgentMessage, Item } from "../../protocol/items";
import { claudeBookkeeping } from "../bookkeeping/claude";

/**
 * What Claude Code writes, with no model behind it, when the provider refuses
 * the API key in its environment. Its ACP agent already removes the wordings
 * that name `/login`, and the turn fails with `auth` for all of them.
 */
const CLAUDE_CODE_REFUSED_KEY = "Invalid API key · Fix external API key";

export function isSignedOutReply(
	item: Item,
	harness: string | undefined,
): boolean {
	return (
		harness !== undefined &&
		claudeBookkeeping.harnesses.includes(harness) &&
		item.kind === "agent_message" &&
		(item as AgentMessage).text?.trim() === CLAUDE_CODE_REFUSED_KEY
	);
}
