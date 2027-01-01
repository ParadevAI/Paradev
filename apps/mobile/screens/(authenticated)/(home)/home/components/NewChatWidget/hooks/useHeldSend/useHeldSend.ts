import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { SendReadiness } from "../../utils/sendReadiness";

interface HeldSend<Message> {
	message: Message;
	/** The failure a retry is running for; null when only waiting. */
	retrying: SendReadiness | null;
}

/**
 * One send at a time. A message sent before the lists it needs have answered is
 * held; after a failed list, it is held until the retry ends, however it ends.
 */
export function useHeldSend<Message>({
	readiness,
	retry,
	send,
}: {
	readiness: SendReadiness;
	retry: () => Promise<unknown>;
	send: (message: Message) => Promise<void>;
}): { submit: (message: Message) => Promise<void>; isHolding: boolean } {
	const sending = useRef(false);
	const [isHolding, setIsHolding] = useState(false);
	const [held, setHeld] = useState<HeldSend<Message> | null>(null);

	const release = async (message: Message) => {
		try {
			await send(message);
		} finally {
			sending.current = false;
			setIsHolding(false);
		}
	};

	const submit = async (message: Message) => {
		if (sending.current) return;
		sending.current = true;
		setIsHolding(true);
		if (readiness === "ready") return release(message);
		if (readiness === "waiting") {
			setHeld({ message, retrying: null });
			return;
		}
		setHeld({ message, retrying: readiness });
		await retry().catch(() => {});
		setHeld((current) => current && { ...current, retrying: null });
	};

	const releaseHeld = useEffectEvent((message: Message) => {
		setHeld(null);
		void release(message);
	});
	useEffect(() => {
		if (!held || readiness === "waiting" || readiness === held.retrying) return;
		releaseHeld(held.message);
	}, [held, readiness]);

	return { submit, isHolding };
}
