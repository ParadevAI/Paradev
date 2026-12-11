import type { ReactNode } from "react";

interface DetailRowProps {
	label: ReactNode;
	hint?: ReactNode;
	action: ReactNode;
}

export function DetailRow({ label, hint, action }: DetailRowProps) {
	return (
		<div className="flex items-center justify-between gap-8 py-3 first:pt-0 last:pb-0">
			<div className="min-w-0 flex-1">
				<div className="text-sm font-medium">{label}</div>
				{hint && (
					<div className="text-xs text-muted-foreground mt-0.5">{hint}</div>
				)}
			</div>
			<div className="shrink-0">{action}</div>
		</div>
	);
}
