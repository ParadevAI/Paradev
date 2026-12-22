import type { ComposerHandle } from "@superset/composer";
import { useFocusEffect } from "expo-router";
import { type RefObject, useCallback, useRef } from "react";

/**
 * A sheet takes first responder, which closes the native composer. Call the
 * returned function before pushing a sheet over an open composer; the
 * composer opens again when this screen is back in front.
 */
export function useReopenComposerOnReturn(
	composerRef: RefObject<ComposerHandle | null>,
): () => void {
	const armed = useRef(false);
	useFocusEffect(
		useCallback(() => {
			if (!armed.current) return;
			armed.current = false;
			composerRef.current?.focus();
		}, [composerRef]),
	);
	return useCallback(() => {
		armed.current = true;
	}, []);
}
