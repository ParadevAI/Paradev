import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

/** What the helper tools do; the API gives them. A thrown error's message is the tool's answer to the model. */
export interface HelperActions {
	start(input: {
		name: string;
		prompt: string;
		toolCallId: string;
	}): Promise<{ id: string }>;
	message(input: { id: string; prompt: string }): Promise<void>;
	/** The helper an `agent_background` call started, or null when it started none. */
	findStarted?(toolCallId: string): Promise<{ id: string } | null>;
}

export const HELPER_TOOLS = ["agent_background", "agent_message"];

const PROMPT = Type.String({
	description:
		"Everything the helper needs: the request, its limits, names and file paths. It sees nothing else of the chat.",
});

const BackgroundParams = Type.Object({
	name: Type.String({
		description: 'A short name for the helper, such as "researcher"',
	}),
	prompt: PROMPT,
});

const MessageParams = Type.Object({
	id: Type.String({ description: "The helper's id, from agent_background" }),
	prompt: PROMPT,
});

const STARTED = (id: string) =>
	`Started: the helper's id is ${id}. It works in the background. Tell the chat in a line what you started, then end the turn. Its report comes as a \`## Background notice\` turn in this chat: don't wait for it or check on it.`;

const SENT =
	"Sent: the helper works on it in the background, with what it did before. Its report comes as a `## Background notice` turn in this chat.";

const text = (value: string) => ({
	content: [{ type: "text" as const, text: value }],
	details: undefined,
});

/**
 * `agent_background` and `agent_message`: a Dev's helpers. Each helper has its own session and runs on the Dev's box,
 * in the background; its report reaches the Dev as a notice turn. Helpers get neither tool: they start no helpers.
 */
export function helperExtension(helpers: HelperActions) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: "agent_background",
			label: "Start a helper",
			description:
				"Start a helper agent in the background for a big piece of work: research, a long document, a batch of changes. It has its own session, your files, bash, skills and apps, but no chat tools, and it starts no helpers. You get its id at once. Answer chat messages and quick questions yourself.",
			promptSnippet: "Start a helper agent in the background",
			parameters: BackgroundParams,
			executionMode: "sequential",
			async execute(toolCallId, params) {
				const name = params.name.trim();
				const prompt = params.prompt.trim();
				if (!name || !prompt)
					throw new Error("A helper needs a name and a prompt");
				const { id } = await helpers.start({ name, prompt, toolCallId });
				return text(STARTED(id));
			},
		});
		pi.registerTool({
			name: "agent_message",
			label: "Message a helper",
			description:
				"Send more work to a helper you started in this chat, by its id. It keeps what it did before. A helper works on one message at a time.",
			promptSnippet: "Send more work to a helper",
			parameters: MessageParams,
			executionMode: "sequential",
			async execute(_toolCallId, params) {
				const prompt = params.prompt.trim();
				if (!prompt) throw new Error("The message is empty");
				await helpers.message({ id: params.id.trim(), prompt });
				return text(SENT);
			},
		});
	};
}

/** What a step that stopped during `agent_background` tells the model, so a retry does not start a second helper. */
export async function helperStartNote(
	helpers: HelperActions | undefined,
	toolCallId: string,
): Promise<string | undefined> {
	const found = await helpers?.findStarted?.(toolCallId);
	if (found === undefined) return undefined;
	return found
		? `it started the helper (id ${found.id}). Do not start it again.`
		: "it did not start a helper.";
}

/** The last part of a helper's system prompt: what it is, and which parts of the Dev's prompt are not for it. */
export function helperPrompt(name: string): string {
	return `## You are a helper
You are "${name}", a helper agent that this Dev started for one piece of work. Nobody in the chat sees you. You have no \`reply\`, \`send_update\` or \`question\` tool, you start no helpers and no background commands: the parts above about those are not for you. Do the work with your files, \`bash\`, skills and apps. Your final message is your report: it goes to the Dev, who tells the chat. Make it complete and short: what you found or changed, with names and paths.`;
}

/** A helper turn's input: the Dev's prompt. */
export const helperInput = (prompt: string) => `## From the Dev\n${prompt}`;
