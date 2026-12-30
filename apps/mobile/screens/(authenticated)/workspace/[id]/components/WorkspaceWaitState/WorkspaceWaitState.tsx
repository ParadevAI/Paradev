import { useContext } from "react";
import { LoadClockContext } from "../../hooks/useLoadClock";
import { DelayedWait } from "./components/DelayedWait";

/** Another chat opened under the same view is another wait. */
export function WorkspaceWaitState({ label }: { label?: string }) {
	const openedAt = useContext(LoadClockContext);
	return <DelayedWait key={openedAt} label={label} />;
}
