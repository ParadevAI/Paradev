import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { OWNER_NOTES_TOOL } from "../prompt/memory/index.ts";

/** Stores the owner's notes in Paradev, in place of what was there. */
export type SaveOwnerNotes = (text: string) => Promise<void>;

const Params = Type.Object({
	text: Type.String({
		description:
			"The whole notes, in markdown: what you keep from before and what is new. Empty clears them",
	}),
});

const SAVED =
	'Saved. Your next turn here loads them under "Your owner\'s preferences".';

/**
 * The `update_owner_notes` tool: replaces the owner's private notes Paradev keeps for the Dev. Offered only where
 * the notes are loaded.
 */
export function ownerNotesExtension(save: SaveOwnerNotes) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: OWNER_NOTES_TOOL,
			label: "Owner's notes",
			description:
				"Replace your owner's private notes (\"Your owner's preferences\") with the whole new text. Merge and replace rather than append; keep it short. Only what your owner shared about themselves.",
			promptSnippet: "Update your owner's private notes",
			parameters: Params,
			executionMode: "sequential",
			async execute(_toolCallId, params) {
				await save(params.text);
				return {
					content: [{ type: "text" as const, text: SAVED }],
					details: undefined,
				};
			},
		});
	};
}
