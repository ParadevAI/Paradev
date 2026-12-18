import { z } from "zod";

export const jevTabSchema = z.object({
	id: z.string().min(1),
	title: z.string(),
	area: z.enum(["main", "sidebar"]),
	createdAt: z.number(),
	activePaneId: z.string().nullable(),
	panes: z.array(
		z.object({
			id: z.string().min(1),
			kind: z.string(),
			/** The agent running in the pane, by its built-in id, e.g. "claude". */
			agent: z.string().optional(),
		}),
	),
});

/** An agent set up on this device, as Settings lists it. */
export const jevAgentSchema = z.object({
	/** What a launch names. */
	id: z.string().min(1),
	/** The built-in agent it is set up from, e.g. "codex"; "custom" for the user's own. */
	presetId: z.string(),
	label: z.string().min(1),
	/** The program it starts, e.g. "agy". */
	command: z.string(),
});

export const jevCommandSchema = z.object({
	command: z.string().trim().min(1).max(500),
	sidebarOpen: z.boolean(),
	/** The pane the user is in, when there is one. */
	focused: z.object({ tabId: z.string(), paneId: z.string() }).nullable(),
	/** The tab shown in the main area, wherever focus is. */
	activeMainTabId: z.string().nullable(),
	tabs: z.array(jevTabSchema).max(40),
	/** The agents the user can start. */
	agents: z.array(jevAgentSchema).max(60),
});

export type JevTab = z.infer<typeof jevTabSchema>;
export type JevAgent = z.infer<typeof jevAgentSchema>;
export type JevCommand = z.infer<typeof jevCommandSchema>;

export type JevIntent =
	| { type: "newTerminal"; name?: string }
	| { type: "newAgent"; agentId: string; name?: string }
	| { type: "openTool"; tool: "changes" | "files" | "browser"; url?: string }
	| { type: "closePanes"; paneIds: string[] }
	| { type: "focusPane"; paneId: string }
	| { type: "renameTab"; tabId: string; title: string }
	| { type: "mergeTabs"; tabIds: string[] }
	| { type: "unmergeTab"; tabId: string }
	| { type: "popOutPane"; paneId: string }
	/** Rows of pane ids, top to bottom; null stands for a new terminal. */
	| { type: "layout"; tabId: string; rows: (string | null)[][] }
	| { type: "zen"; on?: boolean }
	| { type: "split"; direction: "right" | "down" }
	| { type: "sidebar"; open: boolean };

export type JevDecision =
	| { status: "run"; intent: JevIntent }
	| { status: "help" }
	| { status: "not_layout" }
	| { status: "unsure" }
	| { status: "no_name" }
	| { status: "need_two" }
	| { status: "single_pane" }
	| { status: "repeat" }
	| { status: "sidebar_tab" }
	| { status: "ambiguous"; titles: string[] }
	/** An agent is wanted but none of the user's was named; these are theirs. */
	| { status: "which_agent"; agents: string[] };

export interface JevAnswer {
	noul?: number;
	choice?: string;
	probabilities?: Record<string, number>;
}

export type JevAnswers = Record<string, JevAnswer | undefined>;
