import type { SessionSnapshot } from "@superset/chat/core";
import { useMemo, useRef } from "react";
import { pluginPermissionFailures } from "../../utils/pluginPermissionFailures";

/** Keeps its identity until a failure changes, so a streaming reply does not render every row. */
export function usePluginPermissionFailures({ items, turns }: SessionSnapshot) {
	const current = useMemo(() => {
		const failures = pluginPermissionFailures({ items, turns });
		return { failures, written: JSON.stringify([...failures]) };
	}, [items, turns]);
	const kept = useRef(current);
	if (kept.current.written !== current.written) kept.current = current;
	return kept.current.failures;
}
