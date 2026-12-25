import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { TurnFailureKind } from "@superset/chat/protocol";
import { CircleAlert, Gauge } from "lucide-react";

export type FailureAction =
	| "continue"
	| "change_model"
	| "sign_in"
	| "agent_settings"
	| "switch_account"
	| "new_chat";

export const FAILURE_TITLES: Record<TurnFailureKind, MessageDescriptor> = {
	crashed: msg({ message: "The agent crashed" }),
	timeout: msg({ message: "The agent stopped responding" }),
	auth: msg({ message: "Sign in to continue" }),
	network: msg({ message: "Couldn't reach the model provider" }),
	model_unavailable: msg({ message: "This model isn't available" }),
	context_too_long: msg({
		message: "This conversation is too long for the model",
	}),
	refused: msg({ message: "The model declined to continue" }),
	usage_limit: msg({ message: "Usage limit reached" }),
	session_lost: msg({ message: "The agent lost this conversation" }),
	host_stopped: msg({ message: "Paused when Paradev closed" }),
	unknown: msg({ message: "Task interrupted" }),
};

/** The first action is the one most likely to get the task going again. */
export const FAILURE_ACTIONS: Record<
	TurnFailureKind,
	readonly FailureAction[]
> = {
	crashed: ["continue", "change_model"],
	timeout: ["continue", "change_model"],
	auth: ["sign_in", "continue"],
	network: ["continue", "change_model"],
	model_unavailable: ["change_model", "continue"],
	context_too_long: ["new_chat", "continue"],
	refused: ["continue", "change_model"],
	usage_limit: ["switch_account", "change_model", "continue"],
	session_lost: ["continue", "new_chat"],
	host_stopped: ["continue"],
	unknown: ["continue", "change_model"],
};

export const MANUAL_SIGN_IN_TITLE = msg({
	message: "The agent is signed out",
});
export const MANUAL_SIGN_IN_ACTIONS: readonly FailureAction[] = [
	"continue",
	"agent_settings",
];

export const TONES = {
	failure: {
		Icon: CircleAlert,
		icon: "text-destructive",
		collapsedIcon: "text-destructive/70",
	},
	limit: {
		Icon: Gauge,
		icon: "text-warning",
		collapsedIcon: "text-warning/80",
	},
};
