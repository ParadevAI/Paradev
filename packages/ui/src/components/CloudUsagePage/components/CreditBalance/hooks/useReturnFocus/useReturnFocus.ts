import { useRef } from "react";

// The dialogs open from plain buttons, not a DialogTrigger, so Radix has no
// element to return focus to on close.
export function useReturnFocus({ dismissible }: { dismissible: boolean }) {
	const openerRef = useRef<HTMLElement | null>(null);
	const closedOutsideRef = useRef(false);
	return {
		onOpenAutoFocus: () => {
			closedOutsideRef.current = false;
			openerRef.current =
				document.activeElement instanceof HTMLElement
					? document.activeElement
					: null;
		},
		onInteractOutside: (event: Event) => {
			if (!dismissible) {
				event.preventDefault();
				return;
			}
			closedOutsideRef.current = true;
		},
		onCloseAutoFocus: (event: Event) => {
			event.preventDefault();
			const opener = openerRef.current;
			if (closedOutsideRef.current || !opener?.isConnected) return;
			opener.focus();
		},
	};
}
