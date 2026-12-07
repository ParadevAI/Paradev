import { BRAND } from "@superset/shared/brand";
import Link from "next/link";
import type { Comparison as ComparisonData } from "../../../../competitor-copy";
import { DownloadCta } from "../DownloadCta";
import { ComparisonCell } from "./components/ComparisonCell";

export function Comparison({ comparison }: { comparison: ComparisonData }) {
	const { competitor, rows, sourceHref, steps, guide } = comparison;

	return (
		<section
			id="compare"
			aria-labelledby="compare-heading"
			className="scroll-mt-24 border-border border-t py-14 sm:py-20"
		>
			<div className="mx-auto max-w-7xl px-6 sm:px-8">
				<h2
					id="compare-heading"
					className="font-medium text-2xl text-foreground tracking-tight sm:text-4xl"
				>
					{BRAND.NAME} and {competitor}, side by side
				</h2>
				<table className="mt-8 w-full border-collapse text-left sm:mt-10">
					<thead>
						<tr className="grid grid-cols-2 gap-x-4 border-border border-b sm:table-row">
							<th scope="col" className="hidden sm:table-cell sm:w-2/5">
								<span className="sr-only">Feature</span>
							</th>
							<th
								scope="col"
								className="py-3 font-medium text-base text-foreground sm:py-4 sm:text-xl"
							>
								{BRAND.NAME}
							</th>
							<th
								scope="col"
								className="py-3 font-medium text-base text-muted-foreground sm:py-4 sm:text-xl"
							>
								{competitor}
							</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => (
							<tr
								key={row.label}
								className="grid grid-cols-2 gap-x-4 border-border border-b py-4 sm:table-row sm:py-0"
							>
								<th
									scope="row"
									className="col-span-2 pb-2 font-normal text-base text-foreground sm:py-5 sm:pr-6 sm:align-top sm:text-lg"
								>
									{row.label}
								</th>
								<td className="sm:py-5 sm:pr-6 sm:align-top">
									<ComparisonCell cell={row.paradev} />
								</td>
								<td className="sm:py-5 sm:align-top">
									<ComparisonCell cell={row.competitor} muted />
								</td>
							</tr>
						))}
					</tbody>
				</table>
				<p className="mt-4 text-muted-foreground text-xs leading-relaxed">
					{competitor} details are from our{" "}
					<Link
						href={sourceHref}
						className="text-foreground underline underline-offset-4 hover:text-brand"
					>
						full comparison
					</Link>
					. {BRAND.NAME} is not affiliated with {competitor}.
				</p>

				<div className="mt-14 sm:mt-16">
					<h3 className="font-medium text-foreground text-xl tracking-tight sm:text-2xl">
						Switch in {steps.length} steps
					</h3>
					<ol className="mt-6 grid gap-6 sm:grid-cols-3 sm:gap-8">
						{steps.map((step, index) => (
							<li key={step.title} className="border-border border-t pt-5">
								<span className="font-mono text-muted-foreground text-sm">
									{String(index + 1).padStart(2, "0")}
								</span>
								<h4 className="mt-2 font-medium text-foreground">
									{step.title}
								</h4>
								<p className="mt-1 text-muted-foreground text-sm leading-relaxed">
									{step.detail}
								</p>
							</li>
						))}
					</ol>
					<div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
						<DownloadCta source="compare" />
						{guide && (
							<a
								href={guide.href}
								className="text-foreground text-sm underline underline-offset-4 hover:text-brand"
							>
								{guide.label}
							</a>
						)}
					</div>
				</div>
			</div>
		</section>
	);
}
