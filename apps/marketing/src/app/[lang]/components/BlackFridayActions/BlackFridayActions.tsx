"use client";

import { COMPANY } from "@superset/shared/constants";
import { cn } from "@superset/ui/utils";
import { FaGithub } from "react-icons/fa";
import { track } from "@/lib/analytics";

export function BlackFridayActions({
	source,
	className,
}: {
	source: string;
	className?: string;
}) {
	return (
		<div
			className={cn(
				"flex flex-wrap items-center justify-center gap-2 sm:gap-4",
				className,
			)}
		>
			<button
				type="button"
				disabled
				className="bg-foreground text-background px-4 py-2.5 sm:px-6 sm:py-3 text-sm sm:text-base font-normal opacity-50 cursor-not-allowed"
			>
				Offer expired
			</button>
			<button
				type="button"
				className="px-4 py-2.5 sm:px-6 sm:py-3 text-sm sm:text-base font-normal bg-background border border-border text-foreground hover:bg-muted transition-colors flex items-center gap-2"
				onClick={() => {
					track("github_clicked", { source });
					window.open(COMPANY.GITHUB_URL, "_blank", "noopener,noreferrer");
				}}
			>
				Star on GitHub
				<FaGithub aria-hidden className="size-4" />
			</button>
		</div>
	);
}
