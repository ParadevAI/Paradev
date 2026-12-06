import { useEffect } from "react";

/** Delivered once the box opened a turn for the prompt, which shows its own status row. */
export function useLaunchPromptDelivered(
	turns: ReadonlyMap<string, unknown>,
	onDelivered: (() => void) | undefined,
) {
	const delivered = turns.size > 0;
	useEffect(() => {
		if (delivered) onDelivered?.();
	}, [delivered, onDelivered]);
}
