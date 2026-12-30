import type { ThreadSync } from "@superset/chats-sync";
import { useEffect } from "react";

interface UseThreadsOnScreenOptions {
	threadIds: string[];
	/** Streams what the Devs do in these threads; absent while the server has no threads. */
	watch: ((threadIds: string[]) => void) | undefined;
	threadSync: Pick<ThreadSync, "view"> | undefined;
}

/** The threads on screen show their Devs' live steps, and are read while the window has the focus. */
export function useThreadsOnScreen({
	threadIds,
	watch,
	threadSync,
}: UseThreadsOnScreenOptions) {
	const key = threadIds.join();
	useEffect(() => {
		if (!watch || !threadSync || !key) return;
		const ids = [...new Set(key.split(","))];
		watch(ids);
		const view = () =>
			threadSync.view({ threadIds: ids, active: document.hasFocus() });
		view();
		window.addEventListener("focus", view);
		window.addEventListener("blur", view);
		return () => {
			window.removeEventListener("focus", view);
			window.removeEventListener("blur", view);
			watch([]);
			threadSync.view({ threadIds: [], active: false });
		};
	}, [key, watch, threadSync]);
}
