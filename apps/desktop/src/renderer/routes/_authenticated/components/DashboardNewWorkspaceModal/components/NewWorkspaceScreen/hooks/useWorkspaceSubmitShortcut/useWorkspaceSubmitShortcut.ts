import { isEnterSubmit } from "@superset/ui/lib/keyboard";
import { useEffect } from "react";
import { OVERLAY_OPEN_CLASS } from "renderer/lib/overlayOpenClass";

export function useWorkspaceSubmitShortcut(
	enabled: boolean,
	submit: () => void,
) {
	useEffect(() => {
		if (!enabled) return;
		const handler = (event: KeyboardEvent) => {
			if (event.repeat || event.defaultPrevented) return;
			if (!isEnterSubmit(event, { requireMod: true })) return;
			if (document.body.classList.contains(OVERLAY_OPEN_CLASS)) return;
			event.preventDefault();
			submit();
		};
		window.addEventListener("keydown", handler);
		return () => window.removeEventListener("keydown", handler);
	}, [enabled, submit]);
}
