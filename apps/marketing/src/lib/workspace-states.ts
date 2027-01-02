import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export type WorkspaceState =
	| "working"
	| "attention"
	| "finished"
	| "review"
	| "merged";

export const WORKSPACE_STATES: WorkspaceState[] = [
	"working",
	"attention",
	"finished",
	"review",
	"merged",
];

export const WORKSPACE_STATE_LABELS: Record<WorkspaceState, MessageDescriptor> =
	{
		working: msg({ message: "Working" }),
		attention: msg({ message: "Needs attention" }),
		finished: msg({ message: "Finished · unread" }),
		review: msg({ message: "In review" }),
		merged: msg({ message: "Merged" }),
	};
