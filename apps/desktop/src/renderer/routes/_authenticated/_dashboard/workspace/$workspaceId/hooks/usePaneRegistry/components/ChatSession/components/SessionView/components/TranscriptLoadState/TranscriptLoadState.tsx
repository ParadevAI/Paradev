import { msg } from "@lingui/core/macro";
import { useDelayElapsed } from "renderer/hooks/useDelayElapsed";
import { PaneLoader } from "../../../../../PaneLoader";

const SLOW_LOAD_MS = 500;
const LOADING_CHAT = msg({ message: "Loading chat" });

export function TranscriptLoadState({
	empty,
	loading,
}: {
	empty: boolean;
	loading: boolean;
}) {
	const slow = useDelayElapsed(loading, SLOW_LOAD_MS);

	if (!empty || !loading || !slow) return null;
	return (
		<PaneLoader
			className="pointer-events-none absolute inset-0"
			message={LOADING_CHAT}
		/>
	);
}
