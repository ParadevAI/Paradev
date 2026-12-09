import { useEffect } from "react";

export function useLaunchPromptDelivered(
	turns: ReadonlyMap<string, unknown>,
	onDelivered: (() => void) | undefined,
) {
	const delivered = turns.size > 0;
	useEffect(() => {
		if (delivered) onDelivered?.();
	}, [delivered, onDelivered]);
}
