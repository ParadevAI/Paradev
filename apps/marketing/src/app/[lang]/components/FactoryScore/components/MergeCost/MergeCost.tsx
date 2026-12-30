import { Trans, useLingui } from "@lingui/react/macro";
import { formatCurrency, formatNumber } from "@superset/i18n/format";
import { ArrowUpRight, Coins, GitMerge, Minus, Plus } from "lucide-react";
import Link from "next/link";

const COLORS = [
	"#87cae3",
	"#516dc7",
	"#ffd922",
	"#fd8831",
	"#72c951",
	"#e5e2d7",
];

interface MergeCostProps {
	spend: number;
	merges: number;
	maxMerges: number;
	onChange: (merges: number) => void;
}

export function MergeCost({
	spend,
	merges,
	maxMerges,
	onChange,
}: MergeCostProps) {
	const { t, i18n } = useLingui();
	const locale = i18n.locale;
	const amount = spend / merges;
	return (
		<div className="flex flex-col gap-5 rounded-2xl bg-[#161715] p-5 text-paper sm:gap-6 sm:p-8">
			<div className="flex items-center justify-between gap-3 text-sm">
				<h3>
					<Trans>Cost per merged PR</Trans>
				</h3>
				<Link
					href={locale === "en" ? "/stats" : `/${locale}/stats`}
					className="group inline-flex items-center gap-1 text-paper/70 transition-colors hover:text-paper focus-visible:outline-sun"
				>
					<Trans>Model trends</Trans>
					<ArrowUpRight
						aria-hidden
						className="size-3.5 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5"
					/>
				</Link>
			</div>
			<div
				className="text-5xl leading-none tracking-[-0.05em] tabular-nums sm:text-[3.5rem]"
				aria-live="polite"
			>
				{formatCurrency(
					amount,
					"USD",
					{
						maximumFractionDigits: 2,
						minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
					},
					locale,
				)}
			</div>
			<div aria-hidden className="flex h-12 gap-1 sm:h-16">
				{Array.from({ length: merges }, (_, index) => (
					<div
						key={index.toString()}
						className="min-w-0 flex-1 rounded-[4px] bg-[radial-gradient(#1515154d_1px,transparent_1px)] bg-size-[5px_5px] motion-safe:transition-[flex]"
						style={{ backgroundColor: COLORS[index % COLORS.length] }}
					/>
				))}
			</div>
			<dl className="grid grid-cols-[1fr_auto] gap-4 sm:grid-cols-2 border-t border-white/15 pt-5">
				<div>
					<dt className="flex items-start gap-2 text-sm text-paper/75">
						<Coins aria-hidden className="mt-0.5 size-4 shrink-0 text-sun" />
						<Trans>Weekly model cost</Trans>
					</dt>
					<dd className="mt-2 flex min-h-8 items-center text-2xl tracking-tight tabular-nums">
						{formatCurrency(spend, "USD", { maximumFractionDigits: 0 }, locale)}
					</dd>
				</div>
				<div>
					<dt className="flex items-start gap-2 text-sm text-paper/75">
						<GitMerge
							aria-hidden
							className="mt-0.5 size-4 shrink-0 text-[#87cae3]"
						/>
						<Trans>Merged PRs</Trans>
					</dt>
					<dd className="mt-2">
						<fieldset
							aria-label={t({ message: "Merged PRs" })}
							className="flex w-fit items-center rounded-[10px] bg-white/10"
						>
							<button
								type="button"
								className="site-button site-button-small min-w-9 border-white/15 bg-transparent px-2 text-paper enabled:hover:bg-white/15 disabled:cursor-default disabled:opacity-35"
								aria-label={t({ message: "Remove" })}
								disabled={merges <= 1}
								onClick={() => onChange(merges - 1)}
							>
								<Minus aria-hidden className="size-4" />
							</button>
							<span className="w-10 text-center text-base tabular-nums">
								{formatNumber(merges, {}, locale)}
							</span>
							<button
								type="button"
								className="site-button site-button-small min-w-9 border-white/15 bg-transparent px-2 text-paper enabled:hover:bg-white/15 disabled:cursor-default disabled:opacity-35"
								aria-label={t({ message: "Add" })}
								disabled={merges >= maxMerges}
								onClick={() => onChange(merges + 1)}
							>
								<Plus aria-hidden className="size-4" />
							</button>
						</fieldset>
					</dd>
				</div>
			</dl>
			<p className="mt-auto text-pretty text-sm leading-relaxed text-paper/75">
				<Trans>
					Each block represents one merged PR. The estimate uses API prices for
					all sessions, including work that never merged.
				</Trans>
			</p>
		</div>
	);
}
