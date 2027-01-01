import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import type { ReactNode } from "react";

interface LoadFailedProps {
	/** What could not be loaded, as a sentence. */
	children: ReactNode;
	onRetry: () => void;
}

export function LoadFailed({ children, onRetry }: LoadFailedProps) {
	return (
		<div
			role="alert"
			className="flex flex-col items-center gap-3 px-6 py-8 text-center"
		>
			<p className="text-muted-foreground text-sm">{children}</p>
			<Button variant="outline" size="sm" onClick={onRetry}>
				<Trans>Try again</Trans>
			</Button>
		</div>
	);
}
