import { useCallback, useLayoutEffect, useRef, useState } from "react";

export function useCloudAccessRetry({
	organizationId,
	check,
	onAvailable,
	onFailure,
}: {
	organizationId: string | null;
	check: () => Promise<boolean>;
	onAvailable?: () => void;
	onFailure: () => void;
}) {
	const request = useRef(0);
	const latestChoice = useRef(onAvailable);
	useLayoutEffect(() => {
		latestChoice.current = onAvailable;
	}, [onAvailable]);
	const [pending, setPending] = useState(false);
	const cancel = useCallback(() => {
		request.current++;
		setPending(false);
	}, []);

	useLayoutEffect(() => {
		cancel();
		if (!organizationId) return;
		return () => {
			request.current++;
		};
	}, [organizationId, cancel]);

	const retry = useCallback(async () => {
		if (!organizationId) return;
		const id = ++request.current;
		setPending(true);
		const available = await check().catch(() => false);
		if (request.current !== id) return;
		setPending(false);
		if (available) latestChoice.current?.();
		else onFailure();
	}, [organizationId, check, onFailure]);

	return { pending, retry, cancel };
}
