"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { ArrowUpRight, LayoutGrid, Plus, Workflow } from "lucide-react";
import { useState } from "react";
import { ToolBlock } from "./components/ToolBlock";

export function BuildingBlocks() {
	const { t } = useLingui();
	const [showWorkflows, setShowWorkflows] = useState(false);
	const tools = {
		desktop: {
			art: "laptop",
			label: t({ message: "Desktop app" }),
			path: "/download",
		},
		plugins: {
			art: "links",
			label: t({ message: "Plugins" }),
			path: "/plugins",
		},
		browser: {
			art: "code",
			label: t({ message: "Browser" }),
			path: "/browser",
		},
		agents: {
			art: "blocks",
			label: t({ message: "Parallel agents" }),
			path: "/parallel-coding-agents",
		},
		cloud: {
			art: "servers",
			label: t({ message: "Cloud workspaces" }),
			path: "/cloud",
		},
		automations: {
			art: "processor",
			label: t({ message: "Automations" }),
			path: "/automations",
		},
		trends: {
			art: "lines",
			label: t({ message: "Model trends" }),
			path: "/stats",
		},
		cli: {
			art: "terminal",
			label: t({ message: "CLI" }),
			path: `${COMPANY.DOCS_URL}/cli/getting-started`,
		},
	};
	const workflows = [
		{
			first: tools.desktop,
			second: tools.agents,
			description: t({
				message:
					"Give two agents the same issue on separate branches, then compare their changes.",
			}),
		},
		{
			first: tools.automations,
			second: tools.cloud,
			description: t({
				message:
					"Run tests in a cloud workspace whenever a pull request opens.",
			}),
		},
		{
			first: tools.agents,
			second: tools.browser,
			description: t({
				message:
					"Have an agent open a preview, test the fix, and capture a screenshot.",
			}),
		},
	];

	return (
		<section
			id="building-blocks"
			className="mx-auto w-full max-w-7xl scroll-mt-16 px-5 pb-16 sm:px-8 sm:pb-24"
		>
			<div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-14 sm:pt-20">
				<h2 className="display-heading">
					<Trans>Building blocks for your factory</Trans>
				</h2>
				<div className="flex flex-wrap items-center gap-2 sm:gap-3">
					<fieldset
						className="site-segments"
						aria-label={t({ message: "View" })}
					>
						<button
							type="button"
							className="site-segment px-3"
							aria-pressed={!showWorkflows}
							onClick={() => setShowWorkflows(false)}
						>
							<LayoutGrid aria-hidden className="hidden size-4 sm:block" />
							<Trans>Tools</Trans>
						</button>
						<button
							type="button"
							className="site-segment px-3"
							aria-pressed={showWorkflows}
							onClick={() => setShowWorkflows(true)}
						>
							<Workflow aria-hidden className="hidden size-4 sm:block" />
							<Trans>Workflows</Trans>
						</button>
					</fieldset>
					<a
						className="site-button site-button-secondary"
						href={COMPANY.DOCS_URL}
					>
						<Trans>Documentation</Trans>
						<ArrowUpRight aria-hidden className="size-3.5" />
					</a>
				</div>
			</div>
			<div className="overflow-hidden rounded-2xl bg-[#141414] text-paper">
				{showWorkflows ? (
					<div className="divide-y divide-white/10">
						{workflows.map(({ first, second, description }) => (
							<div
								key={second.art}
								className="grid items-center gap-4 px-4 py-6 sm:px-8 md:grid-cols-[1fr_1.4fr] md:py-4 lg:px-12"
							>
								<p className="max-w-md text-pretty text-lg leading-snug tracking-[-0.025em] sm:text-xl lg:text-2xl">
									{description}
								</p>
								<div className="flex items-center justify-center">
									<ToolBlock tool={first} compact />
									<Plus aria-hidden className="size-5 shrink-0 text-paper/50" />
									<ToolBlock tool={second} compact />
								</div>
							</div>
						))}
					</div>
				) : (
					<div className="grid grid-cols-2 md:grid-cols-4">
						{Object.values(tools).map((tool) => (
							<ToolBlock key={tool.art} tool={tool} />
						))}
					</div>
				)}
			</div>
		</section>
	);
}
