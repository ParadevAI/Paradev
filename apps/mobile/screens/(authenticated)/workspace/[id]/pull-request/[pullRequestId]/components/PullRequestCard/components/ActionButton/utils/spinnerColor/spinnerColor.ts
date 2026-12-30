import type { actionEmphasis } from "../../../../../../utils/pullRequestState";

export function spinnerColor(
	emphasis: ReturnType<typeof actionEmphasis>,
	secondaryForeground: string,
): string {
	if (emphasis === "merge") return "#fff";
	if (emphasis === "agent") return "#111";
	return secondaryForeground;
}
