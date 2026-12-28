import { useLingui } from "@lingui/react/macro";
import { SPEED_FAST, SPEED_ULTRAFAST } from "@superset/chat/core";
import type { SessionConfigOption } from "@superset/chat/protocol";
import { Slider } from "@superset/ui/slider";
import { cn } from "@superset/ui/utils";
import { FastForward } from "lucide-react";
import { useState } from "react";
import { LuBrain, LuZap } from "react-icons/lu";
import { TraitToggle } from "./components/TraitToggle";

const SNAP_MOTION_CLASS =
	"transition-[left,right,width] duration-150 ease-[cubic-bezier(0.22,1.1,0.36,1)] motion-reduce:transition-none";

export function EffortSliderCard({
	effort,
	speed,
	thinking,
	onSelect,
}: {
	effort: SessionConfigOption;
	speed: SessionConfigOption | undefined;
	thinking?: SessionConfigOption;
	onSelect: (configId: string, value: string) => void;
}) {
	const { t } = useLingui();
	const offers = (tier: string) =>
		speed?.options.some((entry) => entry.id === tier);
	const levels = effort.options;
	const lastIndex = Math.max(levels.length - 1, 0);
	const settledIndex = Math.max(
		levels.findIndex((level) => level.id === effort.currentValue),
		0,
	);
	// The thumb follows the pointer; the agent hears about it once, on release.
	const [dragIndex, setDragIndex] = useState<number | null>(null);
	const index = dragIndex ?? settledIndex;
	const marks = levels.map((_, i) =>
		lastIndex === 0 ? 0 : (i / lastIndex) * 100,
	);

	return (
		<div className="px-1 pt-0.5 pb-1" data-slot="effort-slider-card">
			<div className="grid grid-cols-[1fr_minmax(0,max-content)_1fr] items-center gap-1">
				<div className="flex min-h-6 justify-start">
					{speed && offers(SPEED_FAST) ? (
						<TraitToggle
							icon={(on) => (
								<LuZap className={cn("size-3.5", on && "fill-current")} />
							)}
							label={t({ message: "Fast" })}
							onSelect={onSelect}
							option={speed}
							value={SPEED_FAST}
						/>
					) : null}
				</div>
				<span className="truncate text-center text-[13px] font-medium text-highlight">
					{levels[index]?.label ?? effort.label}
				</span>
				<div className="flex min-h-6 justify-end">
					{speed && offers(SPEED_ULTRAFAST) ? (
						<TraitToggle
							icon={(on) => (
								<FastForward className={cn("size-3.5", on && "fill-current")} />
							)}
							label={t({ message: "Ultrafast" })}
							onSelect={onSelect}
							option={speed}
							value={SPEED_ULTRAFAST}
						/>
					) : thinking ? (
						<TraitToggle
							icon={() => <LuBrain className="size-3.5" />}
							label={t({ message: "Thinking" })}
							onSelect={onSelect}
							option={thinking}
						/>
					) : null}
				</div>
			</div>
			<div className="mt-1 px-0.5">
				<Slider
					aria-label={effort.label}
					className="group/slider py-0.5"
					max={lastIndex}
					min={0}
					onValueChange={([next]) => setDragIndex(next ?? null)}
					onValueCommit={([next]) => {
						setDragIndex(null);
						const level = next === undefined ? undefined : levels[next];
						if (level && level.id !== effort.currentValue) {
							onSelect(effort.id, level.id);
						}
					}}
					rangeClassName={cn(
						"rounded-full bg-highlight",
						SNAP_MOTION_CLASS,
						index === 0 && "opacity-0",
					)}
					step={1}
					thumbClassName={cn(
						"size-7 cursor-grab border-0 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.05)] hover:ring-0 focus-visible:ring-2 focus-visible:ring-ring/40 active:cursor-grabbing",
						SNAP_MOTION_CLASS,
					)}
					trackClassName="overflow-visible bg-foreground/[0.14] data-[orientation=horizontal]:h-6"
					value={[index]}
				>
					<span
						aria-hidden="true"
						className="pointer-events-none absolute inset-y-0 left-3.5 right-3.5"
					>
						{marks.map((percent, i) => (
							<span
								className={cn(
									"absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors",
									i <= index ? "bg-white/55" : "bg-foreground/[0.28]",
								)}
								key={levels[i]?.id}
								style={{ left: `${percent}%` }}
							/>
						))}
					</span>
				</Slider>
			</div>
		</div>
	);
}
