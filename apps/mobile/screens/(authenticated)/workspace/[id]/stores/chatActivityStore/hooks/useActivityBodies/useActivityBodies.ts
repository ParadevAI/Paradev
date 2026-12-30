import { useEffect } from "react";
import {
	type ActivityBodies,
	useChatActivityStore,
} from "../../chatActivityStore";

/** Lets the activity sheet read tool bodies through this chat: it is another route, outside the chat's providers. */
export function useActivityBodies(bodies: ActivityBodies | undefined): void {
	useEffect(() => {
		if (!bodies) return;
		const { setBodies } = useChatActivityStore.getState();
		setBodies(bodies);
		return () => {
			if (useChatActivityStore.getState().bodies === bodies) setBodies(null);
		};
	}, [bodies]);
}
