import { Trans } from "@lingui/react/macro";
import { Badge } from "@superset/ui/badge";

export function PermissionStatusBadge({
	granted,
}: {
	granted: boolean | undefined;
}) {
	if (granted === true) {
		return (
			<Badge variant="secondary">
				<Trans>Granted</Trans>
			</Badge>
		);
	}
	if (granted === false) {
		return (
			<Badge variant="outline">
				<Trans>Not granted</Trans>
			</Badge>
		);
	}
	return (
		<Badge variant="outline">
			<Trans>Unknown</Trans>
		</Badge>
	);
}
