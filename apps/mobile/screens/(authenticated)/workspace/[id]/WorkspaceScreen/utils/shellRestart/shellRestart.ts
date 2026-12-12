export interface ShellRestart {
	restarting: string | null;
	abandoned: string | null;
}

export type ShellRestartEvent =
	| { type: "start"; id: string }
	| { type: "listed"; id: string }
	| { type: "failed"; id: string }
	| { type: "lapsed"; id: string }
	| { type: "wake" };

export const idleShellRestart: ShellRestart = {
	restarting: null,
	abandoned: null,
};

export function shellRestart(
	state: ShellRestart,
	event: ShellRestartEvent,
): ShellRestart {
	if (event.type === "wake") return { ...state, abandoned: null };
	if (event.type === "start") return { ...state, restarting: event.id };
	if (state.restarting !== event.id) return state;
	if (event.type === "listed") return { ...state, restarting: null };
	return { restarting: null, abandoned: event.id };
}
