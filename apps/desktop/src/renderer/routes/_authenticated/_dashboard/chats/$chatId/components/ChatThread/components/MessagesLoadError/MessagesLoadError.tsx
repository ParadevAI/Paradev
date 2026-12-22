import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";

export function MessagesLoadError({ onRetry }: { onRetry: () => void }) {
	return (
		<div className="flex justify-center px-4 py-3">
			<output className="flex items-center gap-2 text-muted-foreground text-xs">
				<Trans>Couldn't load this chat's messages.</Trans>
				<Button
					className="h-6 px-2 text-xs"
					onClick={onRetry}
					size="sm"
					variant="ghost"
				>
					<Trans>Retry</Trans>
				</Button>
			</output>
		</div>
	);
}
