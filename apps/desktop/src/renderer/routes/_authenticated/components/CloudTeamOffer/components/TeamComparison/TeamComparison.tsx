import { Trans } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { Link } from "@tanstack/react-router";
import { inView } from "framer-motion";
import { useEffect, useRef } from "react";
import { LuArrowRight, LuX } from "react-icons/lu";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";
import type { TeamBenefit } from "../../utils/teamBenefit";

interface TeamComparisonProps {
	benefit: TeamBenefit;
	onCompare: () => void;
	onShown?: () => void;
	onDismiss?: () => void;
}

export function TeamComparison({
	benefit,
	onCompare,
	onShown,
	onDismiss,
}: TeamComparisonProps) {
	const { formatNumber, formatPercent } = useFormat();
	const linkRef = useRef<HTMLAnchorElement>(null);
	useEffect(() => {
		if (!linkRef.current || !onShown) return;
		return inView(linkRef.current, () => onShown());
	}, [onShown]);

	if (benefit.kind === "usage") {
		const percent = formatPercent(Math.max(0, 1 - benefit.fraction), {
			maximumSignificantDigits: 2,
		});
		const gbHours = formatNumber(benefit.gbHours);
		return (
			<div className="mx-auto inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-lg bg-muted/60 pr-0.5 pl-2.5 text-xs">
				<CloudGlyph className="size-3.5 shrink-0 text-muted-foreground" />
				<div className="flex min-w-0 flex-wrap items-center justify-center gap-x-2 text-center">
					<span className="text-muted-foreground">
						{benefit.fraction >= 1 ? (
							<Trans>Pro’s Cloud allowance is used up.</Trans>
						) : (
							<Trans>{percent} of Pro’s Cloud allowance left</Trans>
						)}
					</span>
					<Tooltip>
						<TooltipTrigger asChild>
							<Link
								ref={linkRef}
								to="/settings/billing/plans"
								search={{ highlight: "team" }}
								onClick={onCompare}
								className="inline-flex min-h-7 items-center rounded-sm text-foreground/90 underline decoration-current/50 underline-offset-2 hover:text-foreground"
							>
								<Trans>Compare Team</Trans>
							</Link>
						</TooltipTrigger>
						<TooltipContent>
							<Trans>
								Team includes {gbHours} GB-hours per seat each month.
							</Trans>
						</TooltipContent>
					</Tooltip>
				</div>
				{onDismiss && (
					<button
						type="button"
						onClick={onDismiss}
						className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
					>
						<LuX aria-hidden="true" className="size-3.5" />
						<span className="sr-only">
							<Trans>Dismiss</Trans>
						</span>
					</button>
				)}
			</div>
		);
	}
	if (benefit.kind === "new_workspace") {
		return (
			<Link
				ref={linkRef}
				to="/settings/billing/plans"
				search={{ highlight: "team" }}
				onClick={onCompare}
				className="mx-auto flex min-h-7 items-center gap-1.5 rounded-lg bg-muted/60 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>
				<Trans>Pro plan</Trans>
				<span aria-hidden="true">·</span>
				<span className="text-foreground/90 underline decoration-current/60 underline-offset-2">
					<Trans>Compare Team</Trans>
				</span>
			</Link>
		);
	}
	const count = formatNumber(benefit.count);
	return (
		<div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5 text-xs">
			<div className="flex min-w-0 flex-1 items-start gap-2">
				<CloudGlyph className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
				<span>
					{benefit.perSeat ? (
						<Trans>Team supports up to {count} environments per seat.</Trans>
					) : (
						<Trans>Team supports up to {count} environments.</Trans>
					)}
				</span>
			</div>
			<Link
				ref={linkRef}
				to="/settings/billing/plans"
				search={{ highlight: "team" }}
				onClick={onCompare}
				className="inline-flex shrink-0 items-center gap-1 rounded-md px-1 py-1 font-medium text-foreground hover:bg-accent"
			>
				<Trans>Compare plans</Trans>
				<LuArrowRight className="size-3.5" aria-hidden="true" />
			</Link>
		</div>
	);
}
