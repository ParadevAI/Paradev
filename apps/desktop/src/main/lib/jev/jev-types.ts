import { z } from "zod";

export const jevTabSchema = z.object({
	id: z.string().min(1),
	title: z.string(),
	area: z.enum(["main", "sidebar"]),
	activePaneId: z.string().nullable(),
	panes: z.array(z.object({ id: z.string().min(1), kind: z.string() })),
});

export const jevCommandSchema = z.object({
	command: z.string().trim().min(1).max(500),
	sidebarOpen: z.boolean(),
	/** The pane the user is in, when there is one. */
	focused: z.object({ tabId: z.string(), paneId: z.string() }).nullable(),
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
	| { type: "split"; direction: "right" | "down" }
	| { type: "sidebar"; open: boolean };

export type JevDecision =
	| { status: "run"; intent: JevIntent }
	| { status: "help" }
	| { status: "not_layout" }
	| { status: "unsure" }
	| { status: "ambiguous"; titles: string[] };

export interface JevAnswer {
	noul?: number;
	choice?: string;
	probabilities?: Record<string, number>;
}

export type JevAnswers = Record<string, JevAnswer | undefined>;
