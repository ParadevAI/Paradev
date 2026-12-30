"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import {
	formatCompactNumber,
	formatCurrency,
	formatNumber,
} from "@superset/i18n/format";
import { ANCHORS, factoryScore } from "@superset/trpc/leaderboard-tier";
import { ArrowUpRight, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RangeControl } from "../RangeControl";
import { MergeCost } from "./components/MergeCost";

const EXAMPLE = {
	width: 4,
	depth: 12_000_000,
	output: 6,
	sustain: 18,
	spend: 1_080,
};

const POINTS = Array.from({ length: 100 }, (_, i) => i + 1);

export function FactoryScore() {
	const { t, i18n } = useLingui();
	const [values, setValues] = useState(EXAMPLE);
	const { spend, ...activity } = values;
	const { score } = factoryScore({
		...activity,
		cost: spend / activity.output,
	});
	const locale = i18n.locale;
	const metrics = [
		{
			axis: "width",
			label: t({ message: "Agents running at once" }),
			min: ANCHORS.width[0],
			max: ANCHORS.width[1],
			step: 1,
		},
		{
			axis: "depth",
			label: t({ message: "Tokens per session" }),
			min: ANCHORS.depth[0],
			max: ANCHORS.depth[1],
			step: 1_000_000,
		},
		{
			axis: "output",
			label: t({ message: "Agent PRs merged per week" }),
			min: 1,
			max: ANCHORS.output[1],
			step: 1,
		},
		{
			axis: "sustain",
			label: t({ message: "Active days in the last 30" }),
			min: ANCHORS.sustain[0],
			max: ANCHORS.sustain[1],
			step: 1,
		},
		{
			axis: "spend",
			label: t({ message: "Weekly model cost" }),
			min: 50,
			max: 3_000,
			step: 10,
		},
	] as const;

	return (
		<section
			id="factory"
			className="mx-auto w-full max-w-7xl scroll-mt-16 px-5 sm:px-8"
		>
			<div className="border-y border-border py-16 sm:py-24">
				<div className="mb-10 grid items-end gap-6 lg:grid-cols-[1fr_auto]">
					<div>
						<p className="mb-4 text-sm text-muted-foreground">
							<Trans>The factory</Trans>
						</p>
						<h2 className="display-heading">
							<Trans>What did your agents ship?</Trans>
						</h2>
						<p className="mt-4 max-w-xl text-pretty leading-relaxed text-muted-foreground">
							<Trans>
								Try doubling the number of merged PRs in this example week. With
								the same model spend, the cost per merge drops by half.
							</Trans>
						</p>
					</div>
					<div className="flex flex-wrap gap-2">
						{["/factory-2026", "/leaderboard"].map((path) => (
							<Link
								key={path}
								href={locale === "en" ? path : `/${locale}${path}`}
								className={`group site-button ${path === "/leaderboard" ? "site-button-secondary" : ""}`}
							>
								{path === "/factory-2026" ? (
									<Trans>Factory 2026</Trans>
								) : (
									<Trans>Leaderboard</Trans>
								)}
								<ArrowUpRight
									aria-hidden
									className="size-3.5 transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5"
								/>
							</Link>
						))}
					</div>
				</div>
				<div className="grid gap-4 lg:grid-cols-[.85fr_1.15fr]">
					<MergeCost
						spend={spend}
						merges={activity.output}
						maxMerges={ANCHORS.output[1]}
						onChange={(output) =>
							setValues((current) => ({ ...current, output }))
						}
					/>
					<div className="rounded-2xl border border-foreground/5 bg-muted p-2.5 sm:p-4">
						<div className="mb-3 flex items-center justify-between pl-2 sm:pl-3">
							<h3 className="text-base font-[450] tracking-[-0.02em]">
								<Trans>Factory score</Trans>
							</h3>
							<button
								type="button"
								onClick={() => setValues(EXAMPLE)}
								className="site-button site-button-small site-button-secondary group"
							>
								<RotateCcw
									aria-hidden
									className="size-3.5 motion-safe:transition-transform motion-safe:group-hover:-rotate-45"
								/>
								<Trans>Reset</Trans>
							</button>
						</div>
						<div className="grid grid-cols-[7.75rem_1fr] items-center gap-4 px-2 pt-3 pb-6 sm:grid-cols-[10.75rem_1fr] sm:gap-5 sm:px-3 sm:pt-4 sm:pb-8">
							<output className="text-[2rem] tabular-nums leading-none tracking-[-0.055em] sm:text-5xl">
								{formatNumber(
									score,
									{ maximumFractionDigits: 1, minimumFractionDigits: 1 },
									locale,
								)}
								<span className="text-sm tracking-normal text-muted-foreground sm:text-base">
									{" "}
									/ {formatNumber(100, {}, locale)}
								</span>
							</output>
							<div
								aria-hidden
								className="grid min-w-0 flex-1 grid-cols-[repeat(25,minmax(0,1fr))] grid-flow-col grid-rows-4 gap-[3px] sm:gap-1"
							>
								{POINTS.map((point) => (
									<span
										key={point}
										className={`aspect-square rounded-[2px] ${point <= Math.round(score) ? "bg-pine" : "bg-foreground/10"}`}
									/>
								))}
							</div>
						</div>
						<div className="divide-y divide-border/75 rounded-xl bg-card px-4 ring-1 ring-foreground/5 sm:px-5">
							{metrics.map(({ axis, label, min, max, step }) => {
								const value = values[axis];
								const display =
									axis === "spend"
										? formatCurrency(
												value,
												"USD",
												{ maximumFractionDigits: 0 },
												locale,
											)
										: formatCompactNumber(
												value,
												{ maximumFractionDigits: 1 },
												locale,
											);
								return (
									<label
										key={axis}
										htmlFor={`factory-${axis}`}
										className="group grid grid-cols-[1fr_auto] items-center gap-x-3 pt-3 pb-1 text-sm tracking-[-0.01em] sm:grid-cols-[minmax(0,1.12fr)_1fr_4.5rem] sm:gap-x-5 sm:py-2.5"
									>
										<span>{label}</span>
										<RangeControl
											id={`factory-${axis}`}
											label={label}
											min={min}
											max={max}
											step={step}
											value={value}
											valueText={display}
											onChange={(next) =>
												setValues((current) => ({ ...current, [axis]: next }))
											}
											className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto"
										/>
										<span className="min-w-14 rounded-md bg-muted/70 px-2 py-1 text-center text-[0.8125rem] tabular-nums transition-colors group-focus-within:bg-brand/10 group-focus-within:text-brand">
											{display}
										</span>
									</label>
								);
							})}
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}
