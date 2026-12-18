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
			/** The agent running in a terminal pane, e.g. "claude". */
			agent: z.string().optional(),
		}),
	),
});

export const jevCommandSchema = z.object({
	command: z.string().trim().min(1).max(500),
	sidebarOpen: z.boolean(),
	/** The pane the user is in, when there is one. */
	focused: z.object({ tabId: z.string(), paneId: z.string() }).nullable(),
	/** The tab shown in the main area, wherever focus is. */
	activeMainTabId: z.string().nullable(),
	tabs: z.array(jevTabSchema).max(40),
});

export type JevTab = z.infer<typeof jevTabSchema>;
export type JevCommand = z.infer<typeof jevCommandSchema>;

export type JevIntent =
	| { type: "newTerminal"; name?: string }
	| { type: "newAgent"; agent: "claude"; name?: string }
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
	| { status: "ambiguous"; titles: string[] };

export interface JevAnswer {
	noul?: number;
	choice?: string;
	probabilities?: Record<string, number>;
}

export type JevAnswers = Record<string, JevAnswer | undefined>;
