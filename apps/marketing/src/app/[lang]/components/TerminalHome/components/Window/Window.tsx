import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { WINDOW_IDS, WINDOW_NAMES, type WindowId } from "../../windows";

interface WindowProps {
	id: WindowId;
	legacyId?: string;
	heading: ReactNode;
	lead: ReactNode;
	meta?: ReactNode;
	children: ReactNode;
}

export function Window({
	id,
	legacyId,
	heading,
	lead,
	meta,
	children,
}: WindowProps) {
	const { t } = useLingui();

	return (
		<section
			id={id}
			tabIndex={-1}
			aria-labelledby={`${id}-heading`}
			className="relative scroll-mt-[4.75rem] border-(color:--tty-line) border-t outline-none"
		>
			{legacyId && (
				<span id={legacyId} className="absolute top-0 scroll-mt-[4.75rem]" />
			)}
			<div className="absolute inset-x-2 -top-3 z-10 flex h-6 items-center justify-between gap-4 whitespace-nowrap text-xs sm:inset-x-4">
				<span className="bg-background px-2 text-brand-light">
					{WINDOW_IDS.indexOf(id)}:{t(WINDOW_NAMES[id])}
				</span>
				{meta && (
					<span className="bg-background px-2 text-(color:--tty-dim)">
						{meta}
					</span>
				)}
			</div>
			<header className="grid items-baseline gap-x-10 gap-y-2.5 px-4 pt-10 pb-7 sm:px-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:pt-14 lg:pb-10">
				<h2
					id={`${id}-heading`}
					className="text-balance font-medium text-[1.625rem] text-foreground leading-[1.15] tracking-[-0.045em] sm:text-3xl lg:text-[2.125rem]"
				>
					{heading}
				</h2>
				<p className="max-w-[60ch] text-pretty text-muted-foreground text-sm leading-6">
					{lead}
				</p>
			</header>
			{children}
		</section>
	);
}
