import { action } from "storybook/actions";

const logLeave = action("window.location");
let guarded = false;

interface NavigateEvent extends Event {
	destination: { url: string; sameDocument: boolean };
	navigationType: string;
}

// A web component that sets window.location (a paradev:// deep link, an OAuth URL) would open the desktop app or leave Storybook.
function cancelLeave(event: Event) {
	const navigate = event as NavigateEvent;
	if (!guarded || navigate.destination.sameDocument) return;
	if (navigate.navigationType === "reload") return;
	event.preventDefault();
	logLeave(navigate.destination.url);
}

export function guardPageLeave(on: boolean): void {
	guarded = on;
}

if (typeof window !== "undefined" && "navigation" in window) {
	(window.navigation as EventTarget).addEventListener("navigate", cancelLeave);
}
