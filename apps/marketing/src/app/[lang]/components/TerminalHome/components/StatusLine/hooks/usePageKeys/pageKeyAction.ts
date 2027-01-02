import { WINDOW_IDS, type WindowId } from "../../../../windows";

export type PageKeyAction =
	| { type: "window"; id: WindowId }
	| { type: "move"; step: 1 | -1 }
	| { type: "copy" }
	| { type: "filter" }
	| { type: "download" }
	| { type: "answer" }
	| { type: "help" };

interface KeyInput {
	key: string;
	metaKey: boolean;
	ctrlKey: boolean;
	altKey: boolean;
}

export function pageKeyAction(event: KeyInput): PageKeyAction | null {
	if (event.metaKey || event.ctrlKey || event.altKey) return null;

	const id = /^\d$/.test(event.key) ? WINDOW_IDS[Number(event.key)] : undefined;
	if (id) return { type: "window", id };

	switch (event.key) {
		case "j":
			return { type: "move", step: 1 };
		case "k":
			return { type: "move", step: -1 };
		case "y":
			return { type: "copy" };
		case "/":
			return { type: "filter" };
		case "d":
			return { type: "download" };
		case "Enter":
			return { type: "answer" };
		case "?":
			return { type: "help" };
		default:
			return null;
	}
}
