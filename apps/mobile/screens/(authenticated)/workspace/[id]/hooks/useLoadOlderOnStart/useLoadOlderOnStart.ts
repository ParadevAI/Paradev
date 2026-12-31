import { useCallback, useRef, useState } from "react";

export const OLDER_PAGES_KEEP_POSITION = { data: true, size: true };

/**
 * A page per reach of the top, stopped by a failure until retried, as desktop's
 * Transcript/hooks/useLoadOlderOnReach/useLoadOlderOnReach.ts:8.
 */
export function useLoadOlderOnStart({
	hasOlder,
	onLoadOlder,
}: {
	hasOlder: boolean;
	onLoadOlder: () => Promise<boolean>;
}) {
	const [loading, setLoading] = useState(false);
	const [failed, setFailed] = useState(false);
	const busy = useRef(false);
	if (failed && !hasOlder) setFailed(false);

	const load = useCallback(() => {
		if (busy.current) return;
		busy.current = true;
		setLoading(true);
		setFailed(false);
		void onLoadOlder()
			.catch(() => false)
			.then((loaded) => {
				busy.current = false;
				setLoading(false);
				if (!loaded) setFailed(true);
			});
	}, [onLoadOlder]);

	const onStartReached = useCallback(() => {
		if (hasOlder && !failed) load();
	}, [hasOlder, failed, load]);

	return { onStartReached, loading, failed, retry: load };
}
