import { useEffect } from "react";
import type { UseCloseOnBack } from "./useCloseOnBack.types";

export const useCloseOnBack: UseCloseOnBack = (open, onClose) => {
	useEffect(() => {
		if (!open) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.isComposing) return;
			event.preventDefault();
			onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [open, onClose]);
};
