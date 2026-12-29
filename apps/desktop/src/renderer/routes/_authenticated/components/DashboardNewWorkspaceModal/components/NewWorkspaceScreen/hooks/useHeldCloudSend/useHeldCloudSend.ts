import { useCallback, useEffect, useState } from "react";

interface HeldSend {
	fromOnboarding: boolean;
	prompt: string;
}

export function useHeldCloudSend(organizationId: string | null) {
	const [pending, setPending] = useState<
		(HeldSend & { organizationId: string }) | null
	>(null);
	const setHeldSend = useCallback(
		(send: HeldSend | null) => {
			setPending(send && organizationId ? { ...send, organizationId } : null);
		},
		[organizationId],
	);
	const heldSend = pending?.organizationId === organizationId ? pending : null;
	useEffect(() => {
		if (pending && !heldSend) setPending(null);
	}, [pending, heldSend]);
	return { heldSend, setHeldSend };
}
