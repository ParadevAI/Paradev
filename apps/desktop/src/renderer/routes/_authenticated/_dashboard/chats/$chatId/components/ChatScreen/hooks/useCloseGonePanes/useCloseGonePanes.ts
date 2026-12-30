import { useLayoutEffect, useRef } from "react";
import type { SidePaneData } from "../../types";
import type { SidePanel } from "../useSidePanel";

const NONE: string[] = [];

interface UseCloseGonePanesOptions {
	/** Undefined until they load. */
	items: readonly { id: string }[] | undefined;
	idOf: (data: SidePaneData) => string | null;
	closePanes: SidePanel["closePanes"];
}

/** Closes the tabs of what was here and is gone. A tab of something that was never here stays, for it can still arrive. */
export function useCloseGonePanes({
	items,
	idOf,
	closePanes,
}: UseCloseGonePanesOptions) {
	const seen = useRef(NONE);
	useLayoutEffect(() => {
		if (!items) return;
		const ids = items.map(({ id }) => id);
		const gone = seen.current.filter((id) => !ids.includes(id));
		seen.current = ids;
		if (gone.length === 0) return;
		closePanes((data) => {
			const id = idOf(data);
			return id !== null && gone.includes(id);
		});
	}, [items, idOf, closePanes]);
}
