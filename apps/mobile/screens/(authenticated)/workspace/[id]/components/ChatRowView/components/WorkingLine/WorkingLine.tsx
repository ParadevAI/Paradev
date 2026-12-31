import { useLingui } from "@lingui/react/macro";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Text } from "@/components/ui/text";
import type { WorkingState } from "../../../../utils/chatRows";
import { useElapsedSeconds } from "./hooks/useElapsedSeconds";

export function WorkingLine({ working }: { working: WorkingState }) {
	const { t } = useLingui();
	const { startedAtMs, live, phase, inputRequested } = working;
	const seconds = useElapsedSeconds(startedAtMs, live && phase === "working");
	const requested = inputRequested ? t({ message: "Input requested" }) : null;

	if (phase !== "working") {
		const waiting =
			phase === "input"
				? t({ message: "Waiting for your input" })
				: t({ message: "Waiting on background work" });
		return (
			<Text
				accessibilityLiveRegion="polite"
				className="text-muted-foreground text-[17px]"
			>
				{requested ? `${requested} · ${waiting}` : waiting}
			</Text>
		);
	}

	const clock = !live
		? t({ message: "Working…" })
		: seconds < 60
			? t`Working for ${seconds}s`
			: t`Working for ${Math.floor(seconds / 60)}m ${seconds % 60}s`;
	return (
		<Shimmer className="text-[17px] tabular-nums">
			{requested ? `${requested} · ${clock}` : clock}
		</Shimmer>
	);
}
