import { posix, win32 } from "node:path";
import { type SideChat, sideChatSchema } from "@superset/chat/protocol";
import type { HarnessEnv } from "../../terminal-agents/harness-sessions/types";

/** Where an agent's session files were recorded, packed with them. */
export type BundleManifest = {
	version: 1;
	harnessSessionId: string;
	/** The working directory the agent ran in, as it recorded it. */
	sourceCwd: string;
	/** The directory the files sat in, which absolute paths inside them name. */
	sourceDir: string;
	/** The chat's permission mode and model, which its history does not carry. */
	selections?: { modeId?: string; modelId?: string };
	/** Set when the chat is a side chat, so it stays locked to its mode at the destination. */
	sideChat?: SideChat;
	/** The agent was in a turn when the move started, and the mover asked that it go on at the destination. */
	continuation?: ChatContinuation;
};

export type ChatContinuation = {
	/** The move stopped the turn; without it the turn ended on its own. */
	cut?: true;
	/** What is left to do, as the agent that asked for the move wrote it. */
	note?: string;
	/** Only the chat moved, into a workspace that existed: the files it worked on did not come. */
	chatOnly?: true;
};

export const MAX_CONTINUATION_NOTE_LENGTH = 20_000;

const MAX_SELECTION_LENGTH = 200;

function continuationOf(value: unknown): ChatContinuation | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { cut, note, chatOnly } = value as Record<string, unknown>;
	return {
		...(cut === true ? { cut: true as const } : {}),
		...(chatOnly === true ? { chatOnly: true as const } : {}),
		...(typeof note === "string" && note.trim()
			? { note: note.slice(0, MAX_CONTINUATION_NOTE_LENGTH) }
			: {}),
	};
}

function selectionValue(value: unknown): string | undefined {
	return typeof value === "string" &&
		value.length > 0 &&
		value.length <= MAX_SELECTION_LENGTH
		? value
		: undefined;
}

const PLAIN_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;

/** An id safe to name a file with: no separators, dots or `..`. */
export function isPlainSessionId(id: unknown): id is string {
	return typeof id === "string" && PLAIN_ID.test(id);
}

function isAbsolutePath(value: unknown): value is string {
	return (
		typeof value === "string" &&
		(posix.isAbsolute(value) || win32.isAbsolute(value))
	);
}

/** A manifest read from a bundle, or null when it is not one this host reads. */
export function parseBundleManifest(value: unknown): BundleManifest | null {
	if (typeof value !== "object" || value === null) return null;
	const manifest = value as Record<string, unknown>;
	if (manifest.version !== 1) return null;
	if (!isPlainSessionId(manifest.harnessSessionId)) return null;
	if (!isAbsolutePath(manifest.sourceCwd)) return null;
	if (!isAbsolutePath(manifest.sourceDir)) return null;
	const selections =
		typeof manifest.selections === "object" && manifest.selections !== null
			? (manifest.selections as Record<string, unknown>)
			: {};
	const modeId = selectionValue(selections.modeId);
	const modelId = selectionValue(selections.modelId);
	const continuation = continuationOf(manifest.continuation);
	const sideChat = sideChatSchema.safeParse(manifest.sideChat).data;
	return {
		version: 1,
		harnessSessionId: manifest.harnessSessionId,
		sourceCwd: manifest.sourceCwd,
		sourceDir: manifest.sourceDir,
		...(modeId || modelId
			? {
					selections: {
						...(modeId ? { modeId } : {}),
						...(modelId ? { modelId } : {}),
					},
				}
			: {}),
		...(sideChat ? { sideChat } : {}),
		...(continuation ? { continuation } : {}),
	};
}

/**
 * Moves one agent's own session files between hosts. The rest of a move
 * (history, git, the new workspace) is the same for every agent.
 */
export type TeleportProvider = {
	harnesses: readonly string[];
	/** Terminal agents whose sessions this provider moves, by agent id. */
	terminalAgents: readonly string[];
	/**
	 * Copies the session's files into `stageDir`; returns what `place` needs,
	 * or null when the agent has not written its session yet.
	 */
	collect(input: {
		harnessSessionId: string;
		worktreePath: string;
		env: HarnessEnv;
		locate: () => Promise<string | null>;
		stageDir: string;
	}): Promise<BundleManifest | null>;
	/** Puts the files from `stageDir` where the agent looks, paths rewritten. */
	place(input: {
		manifest: BundleManifest;
		worktreePath: string;
		env: HarnessEnv;
		stageDir: string;
	}): Promise<void>;
};
