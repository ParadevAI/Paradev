import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { LuLoader } from "react-icons/lu";

export type MoreDoneTasksStatus = "loading" | "failed" | "more" | "complete";

interface MoreDoneTasksProps {
	status: MoreDoneTasksStatus;
	onLoadMore: () => void;
}

/** The end of a list of done tasks: the way to the ones not loaded yet. */
export function MoreDoneTasks({ status, onLoadMore }: MoreDoneTasksProps) {
	const { t } = useLingui();
	if (status === "complete") return null;
	return (
		<output className="flex min-h-7 items-center justify-center gap-2 text-muted-foreground text-xs">
			{status === "loading" && (
				<span role="img" aria-label={t({ message: "Loading…" })}>
					<SpinningIcon
						icon={LuLoader}
						className="size-4 animate-[spin_1s_steps(60)_infinite]"
					/>
				</span>
			)}
			{status === "failed" && <Trans>Couldn't load your tasks.</Trans>}
			{status !== "loading" && (
				<Button
					className="h-6 px-2 text-xs"
					onClick={onLoadMore}
					size="sm"
					variant="ghost"
				>
					{status === "failed" ? (
						<Trans>Retry</Trans>
					) : (
						<Trans>Show more</Trans>
					)}
				</Button>
			)}
		</output>
	);
}
