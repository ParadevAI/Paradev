import { useEffect } from "react";

export function optionId(listboxId: string, index: number): string {
	return `${listboxId}-option-${index}`;
}

export function useActiveDescendant(
	owner: HTMLElement | null | undefined,
	listboxId: string,
	selectedIndex: number | null,
) {
	useEffect(() => {
		if (!owner) return;
		owner.setAttribute("aria-controls", listboxId);
		if (selectedIndex == null) owner.removeAttribute("aria-activedescendant");
		else
			owner.setAttribute(
				"aria-activedescendant",
				optionId(listboxId, selectedIndex),
			);
		return () => {
			owner.removeAttribute("aria-controls");
			owner.removeAttribute("aria-activedescendant");
		};
	}, [owner, listboxId, selectedIndex]);
}
