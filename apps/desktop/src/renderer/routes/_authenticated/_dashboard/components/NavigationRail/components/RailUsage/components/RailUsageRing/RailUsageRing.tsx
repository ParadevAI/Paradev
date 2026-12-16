import { useLingui } from "@lingui/react/macro";
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@superset/ui/hover-card";
import { cn } from "@superset/ui/utils";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import {
	type QuotaMeterTone,
	quotaMeterTone,
} from "renderer/utils/usage/quotaMeterTone";
import type { RailUsageEntry } from "../../utils/selectRailUsage";
import { RailUsageWindows } from "./components/RailUsageWindows";

// Sized to fit the 36px rail button: two tracks get a larger box, thinner
// strokes and a smaller glyph so the glyph clears the inner track.
const SINGLE_RING = { size: 28, stroke: 2.5, iconClassName: "size-3.5" };
const DOUBLE_RING = { size: 34, stroke: 2.25, iconClassName: "size-3" };
const RING_SPACING = 4.5;

const RING_STROKE_CLASS: Record<QuotaMeterTone, string> = {
	normal: "stroke-muted-foreground/60 group-hover:stroke-foreground",
	warning: "stroke-amber-500/30 group-hover:stroke-amber-500",
	danger: "stroke-red-500/30 group-hover:stroke-red-500",
};

export function RailUsageRing({
	entry,
	onOpen,
}: {
	entry: RailUsageEntry;
	onOpen: () => void;
}) {
	const { t } = useLingui();
	const isDark = useIsDarkTheme();
	const { account, name: accountName, rings, others } = entry;
	const provider = QUOTA_AGENT_LABELS[account.agent];
	const label = accountName ? `${provider} · ${accountName}` : provider;
	const icon = getPresetIcon(account.agent, isDark);
	const geometry = rings.length > 1 ? DOUBLE_RING : SINGLE_RING;
	const center = geometry.size / 2;
	const outerRadius = (geometry.size - geometry.stroke) / 2;
	const summary = rings
		.map((ring) => `${ring.label} ${ring.usedPercent}%`)
		.join(", ");

	return (
		<HoverCard openDelay={0} closeDelay={80}>
			<HoverCardTrigger asChild>
				<button
					type="button"
					aria-label={t({
						message: `${label} quota used: ${summary}. Open usage settings`,
					})}
					onClick={onOpen}
					className="group relative flex size-9 items-center justify-center rounded-[10px] text-muted-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring"
				>
					<svg
						viewBox={`0 0 ${geometry.size} ${geometry.size}`}
						width={geometry.size}
						height={geometry.size}
						className="-rotate-90"
						fill="none"
						aria-hidden="true"
					>
						{rings.map((ring, index) => {
							const radius = outerRadius - index * RING_SPACING;
							return (
								<g key={ring.id}>
									<circle
										cx={center}
										cy={center}
										r={radius}
										strokeWidth={geometry.stroke}
										className="stroke-current opacity-15"
									/>
									{ring.usedPercent > 0 && (
										<circle
											cx={center}
											cy={center}
											r={radius}
											strokeWidth={geometry.stroke}
											strokeLinecap="round"
											pathLength={100}
											strokeDasharray={`${ring.usedPercent} 100`}
											className={
												RING_STROKE_CLASS[quotaMeterTone(ring.usedPercent)]
											}
										/>
									)}
								</g>
							);
						})}
					</svg>
					{icon && (
						<img
							src={icon}
							alt=""
							className={cn("absolute object-contain", geometry.iconClassName)}
						/>
					)}
				</button>
			</HoverCardTrigger>
			<HoverCardContent
				side="right"
				align="end"
				sideOffset={10}
				className="max-h-[70vh] w-80 overflow-y-auto rounded-lg p-0 duration-100"
			>
				<div className="flex items-center gap-2 border-b px-3 py-2.5">
					{icon && <img src={icon} alt="" className="size-4 object-contain" />}
					<span className="shrink-0 text-[13px] font-medium">{provider}</span>
					{accountName && (
						<span className="truncate text-[12px] text-muted-foreground">
							{accountName}
						</span>
					)}
					{account.plan && (
						<span className="ml-auto rounded bg-muted px-1.5 py-0.5 text-[9px] font-medium uppercase leading-none tracking-wide text-muted-foreground">
							{account.plan}
						</span>
					)}
				</div>
				<RailUsageWindows windows={account.windows} />
				{others.map((other) => (
					<div key={other.account.accountKey} className="border-t">
						<div className="flex items-center gap-2 px-3 pt-2.5">
							<span className="truncate text-[12px] font-medium">
								{other.name}
							</span>
							{other.account.plan && (
								<span className="ml-auto rounded bg-muted px-1.5 py-0.5 text-[9px] font-medium uppercase leading-none tracking-wide text-muted-foreground">
									{other.account.plan}
								</span>
							)}
						</div>
						<RailUsageWindows windows={other.account.windows} />
					</div>
				))}
			</HoverCardContent>
		</HoverCard>
	);
}
