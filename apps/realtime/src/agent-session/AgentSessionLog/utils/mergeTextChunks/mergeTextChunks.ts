type Update = { sessionUpdate: string } & Record<string, unknown>;
type TextChunk = Update & { content: { type: "text"; text: string } };
type Stretch = {
	update: Update;
	key: string | null;
	texts: string[];
	size: number;
};

const STREAMED = new Set(["agent_message_chunk", "agent_thought_chunk"]);

/** JSON can write one character as six, so a merged row stays under the size where a row is cut. */
export const MAX_MERGED_CHARS = 200_000;

function isTextChunk(update: Update): update is TextChunk {
	const content = update.content as { type?: unknown; text?: unknown } | null;
	return (
		STREAMED.has(update.sessionUpdate) &&
		content?.type === "text" &&
		typeof content.text === "string"
	);
}

const withText = (chunk: TextChunk, text: string) => ({
	...chunk,
	content: { ...chunk.content, text },
});

/** Joins neighbouring text deltas of the same message or thought, so a stretch of streamed text is one update. */
export function mergeTextChunks(updates: Update[]): Update[] {
	const stretches: Stretch[] = [];
	for (const update of updates) {
		if (!isTextChunk(update)) {
			stretches.push({ update, key: null, texts: [], size: 0 });
			continue;
		}
		const key = JSON.stringify(withText(update, ""));
		const { text } = update.content;
		const last = stretches.at(-1);
		if (last?.key === key && last.size + text.length <= MAX_MERGED_CHARS) {
			last.texts.push(text);
			last.size += text.length;
		} else stretches.push({ update, key, texts: [text], size: text.length });
	}
	return stretches.map(({ update, texts }) =>
		isTextChunk(update) ? withText(update, texts.join("")) : update,
	);
}
