import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { LuLoaderCircle, LuZap } from "react-icons/lu";

interface EventsLineProps {
	/** Events in the trigger batches folded into this line. */
	count: number;
	/** Of those, the events a trigger turn is still handling. */
	handling: number;
	/** What the Dev said it did with the newest finished batch, when the client has it. */
	outcome: string | null;
}

/**
 * The centred line in a chat where a Dev's triggers took events in the background: "Handling 3 new events…" while
 * the turn runs, "3 events handled" when it ends, and what the Dev did with them.
 */
export function EventsLine({ count, handling, outcome }: EventsLineProps) {
	const { t } = useLingui();
	const handled = count - handling;
	const handledLabel = t({
		message: plural(handled, {
			one: "# event handled",
			other: "# events handled",
		}),
	});
	const label =
		handling <= 0
			? handledLabel
			: handling >= count
				? t({
						message: plural(handling, {
							one: "Handling # new event…",
							other: "Handling # new events…",
						}),
					})
				: t({
						message: plural(handling, {
							one: `${handledLabel} · handling # more…`,
							other: `${handledLabel} · handling # more…`,
						}),
					});
	return (
		<div className="flex flex-col items-center gap-0.5 px-5 pt-3 pb-1 text-center text-xs text-muted-foreground">
			<output className="flex items-center gap-1.5 font-medium">
				{handling > 0 ? (
					<SpinningIcon
						icon={LuLoaderCircle}
						className="size-3 animate-[spin_1s_steps(60)_infinite] motion-reduce:animate-none"
						aria-hidden="true"
					/>
				) : (
					<LuZap className="size-3" aria-hidden="true" />
				)}
				<span className="tabular-nums">{label}</span>
			</output>
			{outcome && (
				<p
					title={outcome}
					className="line-clamp-2 max-w-[480px] text-muted-foreground/80"
				>
					{outcome}
				</p>
			)}
		</div>
	);
}
