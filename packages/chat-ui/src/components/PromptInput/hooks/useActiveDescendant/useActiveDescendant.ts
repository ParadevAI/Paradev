import { useEffect } from "react";

export function optionId(listboxId: string, index: number): string {
	return `${listboxId}-option-${index}`;
}

const claims = new WeakMap<HTMLElement, string>();

export function useActiveDescendant(
	owner: HTMLElement | null | undefined,
	listboxId: string,
	selectedIndex: number | null,
) {
	useEffect(() => {
		if (!owner) return;
		const activeId =
			selectedIndex == null || selectedIndex < 0
				? null
				: optionId(listboxId, selectedIndex);
		claims.set(owner, listboxId);
		const apply = () => {
			if (claims.get(owner) !== listboxId) return;
			if (owner.getAttribute("aria-controls") !== listboxId)
				owner.setAttribute("aria-controls", listboxId);
			if (activeId == null) {
				if (owner.hasAttribute("aria-activedescendant"))
					owner.removeAttribute("aria-activedescendant");
			} else if (owner.getAttribute("aria-activedescendant") !== activeId)
				owner.setAttribute("aria-activedescendant", activeId);
		};
		apply();
		// Lexical's typeahead plugin writes its own ids to these attributes.
		const observer = new MutationObserver(apply);
		observer.observe(owner, {
			attributes: true,
			attributeFilter: ["aria-controls", "aria-activedescendant"],
		});
		return () => {
			observer.disconnect();
			if (claims.get(owner) !== listboxId) return;
			claims.delete(owner);
			owner.removeAttribute("aria-controls");
			owner.removeAttribute("aria-activedescendant");
		};
	}, [owner, listboxId, selectedIndex]);
}
