const KEEPS_ESCAPE =
	'input, textarea, select, [contenteditable], [role="dialog"], [role="menu"], [role="listbox"]';

/** A bare Escape nothing else handled, pressed outside a text field or an open overlay. */
export function isUnclaimedEscape(event: KeyboardEvent): boolean {
	if (event.key !== "Escape" || event.defaultPrevented) return false;
	if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
		return false;
	if (event.isComposing) return false;
	const target = event.target;
	return !(target instanceof Element && target.closest(KEEPS_ESCAPE));
}
