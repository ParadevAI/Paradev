import { useCallback, useEffect, useRef } from "react";

/** Navigations replace the URL, so a host in it is saved and removed, never read as state. */
export function useConsumeHostIntent({
	isOpen,
	waiting = false,
	intentHostId,
	saveHost,
	clearIntent,
}: {
	isOpen: boolean;
	waiting?: boolean;
	intentHostId: string | null;
	saveHost: (hostId: string | null) => void;
	clearIntent: () => void;
}) {
	const consumedHost = useRef<string | null>(null);
	useEffect(() => {
		if (consumedHost.current !== intentHostId) consumedHost.current = null;
		if (
			!isOpen ||
			waiting ||
			!intentHostId ||
			consumedHost.current === intentHostId
		)
			return;
		consumedHost.current = intentHostId;
		saveHost(intentHostId);
		clearIntent();
	}, [isOpen, waiting, intentHostId, saveHost, clearIntent]);

	return useCallback(
		(next: string | null) => {
			if (intentHostId && next !== intentHostId) {
				consumedHost.current = intentHostId;
				clearIntent();
			}
			saveHost(next);
		},
		[intentHostId, saveHost, clearIntent],
	);
}
