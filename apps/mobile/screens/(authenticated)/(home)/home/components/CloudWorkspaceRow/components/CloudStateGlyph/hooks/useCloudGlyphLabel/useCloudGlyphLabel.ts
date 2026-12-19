import { useLingui } from "@lingui/react/macro";
import type { CloudGlyphState } from "../../utils/cloudGlyphState";

export function useCloudGlyphLabel(): (state: CloudGlyphState) => string {
	const { t } = useLingui();
	return (state) =>
		state === "asleep"
			? t({ message: "Cloud workspace: asleep" })
			: state === "waking"
				? t({ message: "Cloud workspace: waking" })
				: t({ message: "Cloud workspace" });
}
