import { BRAND } from "@superset/shared/brand";
import Link from "next/link";
import { DownloadLink } from "@/app/[lang]/components/DownloadLink";
import type { Comparison } from "../../competitor-copy";

export function CompetitorComparison({
	comparison,
}: {
	comparison: Comparison;
}) {
	const { competitor, rows, sourceHref, steps, guide } = comparison;

	return (
		<section
			id="compare"
			aria-labelledby="compare-heading"
			className="relative scroll-mt-24 py-16 sm:py-24"
		>
			<div className="mx-auto grid max-w-7xl grid-cols-1 gap-16 px-6 sm:px-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-20">
				<div>
					<h2
						id="compare-heading"
						className="font-medium text-2xl text-foreground tracking-tight sm:text-3xl"
					>
						{BRAND.NAME} and {competitor}, side by side
					</h2>
					<table className="mt-8 w-full border-collapse text-left text-sm">
						<thead>
							<tr className="grid grid-cols-2 gap-x-4 border-border border-b sm:table-row">
								<th scope="col" className="hidden py-3 pr-4 sm:table-cell">
									<span className="sr-only">Feature</span>
								</th>
								<th
									scope="col"
									className="py-3 font-medium text-foreground sm:pr-4"
								>
									{BRAND.NAME}
								</th>
								<th
									scope="col"
									className="py-3 font-medium text-muted-foreground"
								>
									{competitor}
								</th>
							</tr>
						</thead>
						<tbody>
							{rows.map((row) => (
								<tr
									key={row.label}
									className="grid grid-cols-2 gap-x-4 border-border border-b py-3 sm:table-row sm:py-0"
								>
									<th
										scope="row"
										className="col-span-2 pb-1 font-mono text-muted-foreground text-xs uppercase tracking-wider sm:w-1/5 sm:py-4 sm:pr-4 sm:align-top sm:font-sans sm:text-sm sm:font-normal sm:normal-case sm:tracking-normal"
									>
										{row.label}
									</th>
									<td className="text-foreground leading-relaxed sm:py-4 sm:pr-4 sm:align-top">
										{row.paradev}
									</td>
									<td className="text-muted-foreground leading-relaxed sm:py-4 sm:align-top">
										{row.competitor}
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
				</div>

				<div>
					<h2 className="font-medium text-2xl text-foreground tracking-tight sm:text-3xl">
						Switch in {steps.length} steps
					</h2>
					<ol className="mt-8 border-border border-t">
						{steps.map((step, index) => (
							<li
								key={step.title}
								className="grid grid-cols-[2.5rem_1fr] gap-2 border-border border-b py-5"
							>
								<span className="font-mono text-muted-foreground text-sm">
									{String(index + 1).padStart(2, "0")}
								</span>
								<div>
									<h3 className="font-medium text-foreground">{step.title}</h3>
									<p className="mt-1 text-muted-foreground text-sm leading-relaxed">
										{step.detail}
									</p>
									{step.download && (
										<DownloadLink
											source="compare"
											className="mt-4 inline-block bg-foreground px-5 py-2.5 font-medium text-background text-sm transition-opacity hover:opacity-90"
										>
											Download {BRAND.NAME}
										</DownloadLink>
									)}
								</div>
							</li>
						))}
					</ol>
					{guide && (
						<a
							href={guide.href}
							className="mt-4 inline-block text-foreground text-sm underline underline-offset-4 hover:text-brand"
						>
							{guide.label}
						</a>
					)}
				</div>
			</div>
		</section>
	);
}
