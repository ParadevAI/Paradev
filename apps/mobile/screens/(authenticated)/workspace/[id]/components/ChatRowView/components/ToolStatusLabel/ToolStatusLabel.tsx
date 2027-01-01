import { Trans } from "@lingui/react/macro";
import type { ToolCallStatus } from "@superset/chat/protocol";
import { Text } from "@/components/ui/text";

export function ToolStatusLabel({ status }: { status: ToolCallStatus }) {
	switch (status) {
		case "failed":
			return (
				<Text className="ml-1.5 shrink-0 text-xs text-destructive">
					<Trans>Failed</Trans>
				</Text>
			);
		case "declined":
			return (
				<Text className="ml-1.5 shrink-0 text-xs text-destructive">
					<Trans>Denied</Trans>
				</Text>
			);
		case "canceled":
			return (
				<Text className="ml-1.5 shrink-0 text-xs text-muted-foreground">
					<Trans>Stopped</Trans>
				</Text>
			);
		default:
			return null;
	}
}
