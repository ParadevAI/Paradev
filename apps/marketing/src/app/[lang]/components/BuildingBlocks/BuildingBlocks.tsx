import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

export function BuildingBlocks() {
	const { t, i18n } = useLingui();
	const modules = [
		["laptop", t({ message: "Desktop app" }), "/download"],
		["links", t({ message: "Plugins" }), "/plugins"],
		["code", t({ message: "Browser" }), "/browser"],
		["blocks", t({ message: "Parallel agents" }), "/parallel-coding-agents"],
		["servers", t({ message: "Cloud workspaces" }), "/cloud"],
		["processor", t({ message: "Automations" }), "/automations"],
		["lines", t({ message: "Model trends" }), "/stats"],
		[
			"terminal",
			t({ message: "CLI" }),
			`${COMPANY.DOCS_URL}/cli/getting-started`,
		],
	] as const;

	return (
		<section className="mx-auto w-full max-w-7xl px-5 pb-16 sm:px-8 sm:pb-24">
			<div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-t border-border pt-14 sm:pt-20">
				<h2 className="display-heading text-balance">
					<Trans>Building blocks for your factory</Trans>
				</h2>
				<a
					className="site-button site-button-secondary"
					href={COMPANY.DOCS_URL}
				>
					<Trans>Documentation</Trans>
					<ArrowUpRight aria-hidden className="size-3.5" />
				</a>
			</div>
			<div className="grid grid-cols-2 overflow-hidden rounded-2xl bg-[#141414] text-paper md:grid-cols-4">
				{modules.map(([art, label, path]) => (
					<Link
						key={art}
						href={
							i18n.locale === "en" || !path.startsWith("/")
								? path
								: `/${i18n.locale}${path}`
						}
						className="group flex min-w-0 flex-col justify-between border-r border-b border-white/10 px-4 pt-3 pb-4 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-sun sm:px-6 sm:pt-5 sm:pb-6"
					>
						<div className="flex aspect-[4/3] items-center justify-center overflow-hidden">
							<Image
								alt=""
								src={`/vision/blocks/${art}.png`}
								width={640}
								height={360}
								sizes="(max-width: 767px) 60vw, (max-width: 1280px) 30vw, 360px"
								className="h-auto w-[133.333%] max-w-none shrink-0 motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:-translate-y-1.5"
							/>
						</div>
						<span className="mt-4 flex items-center justify-between gap-2 text-sm tracking-[-0.015em] sm:text-base">
							{label}
							<ArrowUpRight
								aria-hidden
								className="size-4 shrink-0 text-paper/60 transition-colors group-hover:text-sun"
							/>
						</span>
					</Link>
				))}
			</div>
		</section>
	);
}
