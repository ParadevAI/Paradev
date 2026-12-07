import { HiMiniCheck, HiMiniMinus } from "react-icons/hi2";
import type { ComparisonMark } from "../../../../../../competitor-copy";

export function ComparisonCell({
	cell,
	muted = false,
}: {
	cell: ComparisonMark;
	muted?: boolean;
}) {
	return (
		<div className="flex items-start gap-2.5">
			{cell.yes ? (
				<HiMiniCheck
					aria-hidden="true"
					className={`mt-0.5 size-5 shrink-0 sm:size-6 ${muted ? "text-foreground/70" : "text-brand"}`}
				/>
			) : (
				<HiMiniMinus
					aria-hidden="true"
					className="mt-0.5 size-5 shrink-0 text-muted-foreground/60 sm:size-6"
				/>
			)}
			<span className="sr-only">{cell.yes ? "Yes" : "No"}</span>
			{cell.note && (
				<span
					className={`text-sm leading-relaxed sm:text-base ${muted ? "text-muted-foreground" : "text-foreground"}`}
				>
					{cell.note}
				</span>
			)}
		</div>
	);
}
