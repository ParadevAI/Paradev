import type { ReactNode } from "react";

interface WorkspaceComposerLayoutProps {
	action: ReactNode;
	children: ReactNode;
}

export function WorkspaceComposerLayout({
	action,
	children,
}: WorkspaceComposerLayoutProps) {
	return (
		<div className="mx-auto flex w-full max-w-[640px] shrink-0 flex-col px-3 pb-4 [--picker-row:2.375rem] [--prompt-input-max-height:max(4.5rem,64cqh-6rem)] @lg:px-6">
			<div className="flex min-h-[calc(36cqh-var(--picker-row))] flex-col justify-end pt-12">
				<div className="flex min-h-[clamp(2.5rem,16cqh-var(--picker-row),8rem)] items-start justify-center pb-3">
					{action}
				</div>
			</div>
			{children}
		</div>
	);
}
