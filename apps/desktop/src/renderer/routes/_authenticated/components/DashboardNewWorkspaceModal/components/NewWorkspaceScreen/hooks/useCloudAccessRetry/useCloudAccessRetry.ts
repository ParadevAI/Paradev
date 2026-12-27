import { useCallback, useEffect, useRef, useState } from "react";

export function useCloudAccessRetry({
	organizationId,
	check,
	onFailure,
}: {
	organizationId: string | null;
	check: () => Promise<boolean>;
	onFailure: () => void;
}) {
	const request = useRef(0);
	const [pending, setPending] = useState(false);
	const cancel = useCallback(() => {
		request.current++;
		setPending(false);
	}, []);

	useEffect(() => {
		cancel();
		if (!organizationId) return;
		return () => {
			request.current++;
		};
	}, [organizationId, cancel]);

	const retry = useCallback(
		async (onAvailable?: () => void) => {
			if (!organizationId) return;
			const id = ++request.current;
			setPending(true);
			const available = await check().catch(() => false);
			if (request.current !== id) return;
			setPending(false);
			if (available) onAvailable?.();
			else onFailure();
		},
		[organizationId, check, onFailure],
	);

	return { pending, retry, cancel };
}
