import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { useState } from "react";

export function useConnectionProgress() {
	const [startedHere, setStartedHere] = useState(false);
	const [continued, setContinued] = useState(false);
	const [inferred, setInferred] = useState<PluginConnectRequest | null>(null);
	const [initiallySatisfied, setInitiallySatisfied] = useState<boolean | null>(
		null,
	);
	return {
		startedHere,
		setStartedHere,
		continued,
		setContinued,
		inferred,
		setInferred,
		initiallySatisfied,
		setInitiallySatisfied,
	};
}
