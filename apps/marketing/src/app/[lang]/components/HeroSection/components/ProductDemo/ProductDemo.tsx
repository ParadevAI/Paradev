"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { type ActiveDemo, AppMockup } from "../AppMockup";
import { DEMO_OPTIONS } from "./constants";

export function ProductDemo({ withIntro = false }: { withIntro?: boolean }) {
	const [activeOption, setActiveOption] = useState<ActiveDemo>(
		"Orchestrate Parallel Agents",
	);
	const { t } = useLingui();

	return (
		<div className="flex flex-col items-center gap-6">
			{withIntro && (
				<div className="mx-auto grid max-w-3xl text-center">
					<p className="mb-4 text-sm text-muted-foreground">
						<Trans>How it works</Trans>
					</p>
					{DEMO_OPTIONS.map((option) => (
						<div
							key={option.id}
							className={`col-start-1 row-start-2 ${activeOption === option.id ? "" : "invisible"}`}
						>
							<h2 className="display-heading">{t(option.title)}</h2>
							<p className="mx-auto mt-4 max-w-xl text-pretty leading-relaxed text-muted-foreground">
								{t(option.description)}
							</p>
						</div>
					))}
				</div>
			)}
			<div className="site-segments grid w-full grid-cols-2 sm:grid-cols-4 lg:w-fit">
				{DEMO_OPTIONS.map((option) => (
					<button
						type="button"
						key={option.id}
						aria-pressed={activeOption === option.id}
						onClick={() => setActiveOption(option.id)}
						className="site-segment min-w-0 text-balance px-2 leading-tight sm:px-3 lg:px-5 lg:py-2.5"
					>
						<option.icon
							aria-hidden
							className={`hidden size-4 shrink-0 sm:block ${activeOption === option.id ? "text-pine" : ""}`}
						/>
						<span className="[overflow-wrap:anywhere]">{t(option.label)}</span>
					</button>
				))}
			</div>
			<div className="w-full overflow-hidden rounded-2xl bg-[#141414] bg-[url(/vision/blocks/pattern.png)] bg-cover bg-center p-2.5 ring-1 ring-inset ring-foreground/5 sm:p-8 lg:p-[4.5%] [&>div]:shadow-[0_3px_6px_#181c1510,0_12px_28px_#181c1512]">
				<AppMockup activeDemo={activeOption} />
			</div>
		</div>
	);
}
