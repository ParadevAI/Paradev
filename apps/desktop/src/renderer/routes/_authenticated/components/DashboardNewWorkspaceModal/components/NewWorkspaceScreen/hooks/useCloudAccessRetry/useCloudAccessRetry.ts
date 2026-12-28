import { useCallback, useLayoutEffect, useRef, useState } from "react";

import type { CloudEntryState } from "../../utils/cloudEntryState";

export function useCloudAccessRetry({
	organizationId,
	check,
	onResolved,
	onFailure,
}: {
	organizationId: string | null;
	check: () => Promise<CloudEntryState>;
	onResolved?: (access: CloudEntryState) => void;
	onFailure: () => void;
}) {
	const request = useRef(0);
	const latestChoice = useRef(onResolved);
	useLayoutEffect(() => {
		latestChoice.current = onResolved;
	}, [onResolved]);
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
		const access = await check().catch(() => "error" as const);
		if (request.current !== id) return;
		setPending(false);
		if (access === "error" || access === "checking") onFailure();
		else latestChoice.current?.(access);
	}, [organizationId, check, onFailure]);

	return { pending, retry, cancel };
}
