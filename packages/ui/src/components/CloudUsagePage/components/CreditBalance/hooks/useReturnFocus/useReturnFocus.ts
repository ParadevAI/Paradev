import { type FocusEvent, useRef } from "react";

// The dialogs open from plain buttons, not a DialogTrigger, so Radix has no
// element to return focus to on close.
export function useReturnFocus({ dismissible }: { dismissible: boolean }) {
	const openerRef = useRef<HTMLElement | null | undefined>(undefined);
	const closedOutsideRef = useRef(false);
	return {
		onFocusCapture: (event: FocusEvent) => {
			if (openerRef.current !== undefined) return;
			openerRef.current =
				event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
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
			const closedOutside = closedOutsideRef.current;
			openerRef.current = undefined;
			closedOutsideRef.current = false;
			if (closedOutside || !opener?.isConnected) return;
			opener.focus();
		},
	};
}
