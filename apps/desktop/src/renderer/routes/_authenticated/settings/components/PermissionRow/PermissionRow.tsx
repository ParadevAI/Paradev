import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Label } from "@superset/ui/label";
import { LuExternalLink } from "react-icons/lu";
import { HighlightText } from "renderer/routes/_authenticated/settings/components/HighlightText";
import { useSettingsSearchQuery } from "renderer/stores/settings-state";
import { PermissionStatusBadge } from "./components/PermissionStatusBadge";

interface PermissionRowProps {
	label: string;
	description: string;
	granted: boolean | undefined;
	onRequest: () => void;
}

export function PermissionRow({
	label,
	description,
	granted,
	onRequest,
}: PermissionRowProps) {
	const searchQuery = useSettingsSearchQuery();

	return (
		<div className="flex items-center justify-between gap-6">
			<div className="min-w-0 flex-1 space-y-0.5">
				<Label className="text-sm font-medium">
					<HighlightText text={label} query={searchQuery} />
				</Label>
				<p className="text-xs text-muted-foreground">
					<HighlightText text={description} query={searchQuery} />
				</p>
			</div>
			<div className="flex items-center gap-3 shrink-0">
				<PermissionStatusBadge granted={granted} />
				<Button variant="outline" size="sm" onClick={onRequest}>
					<LuExternalLink className="h-3.5 w-3.5 mr-1.5" />
					<Trans>Open settings</Trans>
				</Button>
			</div>
		</div>
	);
}
