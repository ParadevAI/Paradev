"use client";

import { useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { type ActiveDemo, AppMockup } from "../AppMockup";
import { DEMO_OPTIONS } from "./constants";

export function ProductDemo() {
	const [activeOption, setActiveOption] = useState<ActiveDemo>(
		"Orchestrate Parallel Agents",
	);
	const { t } = useLingui();

	return (
		<div className="flex flex-col items-center gap-6">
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
			<div className="w-full overflow-hidden rounded-2xl bg-muted p-2 ring-1 ring-inset ring-foreground/5 sm:p-6 lg:p-9 [&>div]:shadow-[0_3px_6px_#181c1510,0_12px_28px_#181c1512]">
				<AppMockup activeDemo={activeOption} />
			</div>
		</div>
	);
}
