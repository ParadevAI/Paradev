import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Label } from "@superset/ui/label";
import { toast } from "@superset/ui/sonner";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { HighlightText } from "renderer/routes/_authenticated/settings/components/HighlightText";
import { useSettingsSearchQuery } from "renderer/stores/settings-state";

type SitePermission =
	| "microphone"
	| "clipboard-read"
	| "geolocation"
	| "notifications";

export function SitePermissionsSettings() {
	const { t } = useLingui();
	const searchQuery = useSettingsSearchQuery();
	const utils = electronTrpc.useUtils();
	const {
		data: entries = [],
		isError,
		refetch,
	} = electronTrpc.browserSitePermissions.list.useQuery();
	const remove = electronTrpc.browserSitePermissions.remove.useMutation({
		onError: () =>
			toast.error(t({ message: "Could not remove the site permission." })),
		onSettled: () => utils.browserSitePermissions.list.invalidate(),
	});

	const permissionLabel: Record<SitePermission, string> = {
		microphone: t({ message: "Microphone" }),
		"clipboard-read": t({ message: "Clipboard" }),
		geolocation: t({ message: "Location", context: "geolocation" }),
		notifications: t({ message: "Notifications" }),
	};

	const removeLabel = (entry: {
		origin: string;
		permission: SitePermission;
	}) => {
		const permission = permissionLabel[entry.permission];
		const origin = entry.origin;
		return t({ message: `Remove ${permission} permission for ${origin}` });
	};

	return (
		<div className="space-y-3">
			<div className="space-y-0.5">
				<Label className="text-sm font-medium">
					<HighlightText
						text={t({ message: "Site permissions" })}
						query={searchQuery}
					/>
				</Label>
				<p className="text-xs text-muted-foreground">
					<Trans>
						Sites you allowed or blocked. Remove a site to be asked again.
					</Trans>
				</p>
			</div>
			{isError ? (
				<div className="flex items-center gap-3">
					<p className="text-xs text-muted-foreground">
						<Trans>Could not load site permissions.</Trans>
					</p>
					<Button variant="outline" size="sm" onClick={() => refetch()}>
						<Trans>Try again</Trans>
					</Button>
				</div>
			) : entries.length === 0 ? (
				<p className="text-xs text-muted-foreground">
					<Trans>No saved site permissions.</Trans>
				</p>
			) : (
				<ul className="divide-y rounded-md border">
					{entries.map((entry) => (
						<li
							key={`${entry.origin} ${entry.permission}`}
							className="flex items-center justify-between gap-4 px-3 py-2"
						>
							<div className="min-w-0">
								<p className="truncate text-sm" title={entry.origin}>
									{entry.origin}
								</p>
								<p className="text-xs text-muted-foreground">
									{permissionLabel[entry.permission]}
									{" · "}
									{entry.grant === "allow" ? (
										<Trans>Allowed</Trans>
									) : (
										<Trans>Blocked</Trans>
									)}
								</p>
							</div>
							<Button
								variant="outline"
								size="sm"
								className="shrink-0"
								disabled={remove.isPending}
								aria-label={removeLabel(entry)}
								onClick={() =>
									remove.mutate({
										origin: entry.origin,
										permission: entry.permission,
									})
								}
							>
								<Trans>Remove</Trans>
							</Button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
