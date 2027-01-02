import { Trans, useLingui } from "@lingui/react/macro";
import { formatNumber } from "@superset/i18n/format";
import { ArrowDown, ArrowUp } from "lucide-react";
import { WorkspacePanel } from "./components/WorkspacePanel";
import { HOW_IT_WORKS_STEPS } from "./constants";
import styles from "./HowItWorksSection.module.css";

export function HowItWorksSection() {
	const { t, i18n } = useLingui();

	return (
		<ol className="mx-auto w-full max-w-7xl px-5 sm:px-8">
			{HOW_IT_WORKS_STEPS.map(
				({ id, chapter, icon: Icon, title, description }, index) => {
					const next = HOW_IT_WORKS_STEPS[index + 1];
					const number = formatNumber(
						index + 1,
						{ minimumIntegerDigits: 2 },
						i18n.locale,
					);

					return (
						<li
							key={id}
							id={id}
							className={`${styles.chapter} relative grid scroll-mt-16 gap-y-6 py-12 sm:py-16 md:grid-cols-[43%_53%] md:items-center md:justify-between lg:py-20 first:lg:pt-16`}
						>
							<div className="relative pl-12 sm:pl-16 lg:pl-20">
								<div className="flex min-h-9 items-center gap-2 font-mono text-xs font-medium uppercase tracking-[0.15em] text-[#ff9555] sm:min-h-11">
									<span className="absolute left-0 grid size-9 place-items-center rounded-full border border-[#ff8642]/40 bg-[#2a1c15] sm:size-11">
										<Icon aria-hidden className="size-[18px] sm:size-5" />
									</span>
									<Trans>Chapter {number}</Trans>
								</div>
								<h2 className="mt-3 text-[1.875rem] font-medium wrap-anywhere leading-[1.1] tracking-[-0.04em] text-balance lg:text-[2.75rem]">
									{t(title)}
								</h2>
								<p className="mt-4 max-w-sm wrap-anywhere leading-relaxed text-pretty text-muted-foreground lg:text-lg">
									{t(description)}
								</p>
							</div>
							<div className="relative isolate min-w-0 pl-12 sm:pl-16 md:row-span-2 md:pl-0">
								<div
									aria-hidden
									className="absolute -inset-y-8 inset-x-0 -z-10 bg-[radial-gradient(ellipse,#e66d3040,transparent_74%)]"
								/>
								<WorkspacePanel chapter={chapter} />
							</div>
							<a
								className="group ml-12 inline-flex min-h-11 w-fit items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:ml-16 md:self-start lg:ml-20"
								href={next ? `#${next.id}` : "#intro"}
							>
								{next ? (
									<>
										<Trans>Next chapter</Trans>
										<ArrowDown
											aria-hidden
											className="size-4 text-[#ff9555] motion-safe:transition-transform motion-safe:group-hover:translate-y-0.5"
										/>
									</>
								) : (
									<>
										<Trans>Back to top</Trans>
										<ArrowUp
											aria-hidden
											className="size-4 text-[#ff9555] motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5"
										/>
									</>
								)}
							</a>
						</li>
					);
				},
			)}
		</ol>
	);
}
