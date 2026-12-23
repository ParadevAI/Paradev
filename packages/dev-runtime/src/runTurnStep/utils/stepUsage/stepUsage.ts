import type { AssistantMessage } from "@superset_sh/harness/embed/ai";

/** What one model spent in a step; `inputTokens` counts the cached input too, as chats.model_usage does. */
export interface ModelUsage {
	model: string;
	inputTokens: number;
	outputTokens: number;
	cacheReadTokens: number;
	cacheWriteTokens: number;
}

export function stepUsage(entries: unknown[]): ModelUsage[] {
	const byModel = new Map<string, ModelUsage>();
	for (const entry of entries as {
		type: string;
		message?: AssistantMessage;
	}[]) {
		if (entry.type !== "message" || entry.message?.role !== "assistant")
			continue;
		const { model, usage } = entry.message;
		const spent = byModel.get(model) ?? {
			model,
			inputTokens: 0,
			outputTokens: 0,
			cacheReadTokens: 0,
			cacheWriteTokens: 0,
		};
		spent.inputTokens += usage.input + usage.cacheRead + usage.cacheWrite;
		spent.outputTokens += usage.output;
		spent.cacheReadTokens += usage.cacheRead;
		spent.cacheWriteTokens += usage.cacheWrite;
		byModel.set(model, spent);
	}
	return [...byModel.values()];
}

export const total = (models: ModelUsage[]) => ({
	inputTokens: models.reduce((sum, m) => sum + m.inputTokens, 0),
	outputTokens: models.reduce((sum, m) => sum + m.outputTokens, 0),
});
