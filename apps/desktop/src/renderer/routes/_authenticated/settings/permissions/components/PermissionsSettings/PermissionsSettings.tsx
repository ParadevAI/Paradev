import { Trans, useLingui } from "@lingui/react/macro";
import { Skeleton } from "@superset/ui/skeleton";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { NotificationPermissionRow } from "renderer/routes/_authenticated/settings/components/NotificationPermissionRow";
import { PermissionRow } from "renderer/routes/_authenticated/settings/components/PermissionRow";
import {
	isItemVisible,
	SETTING_ITEM_ID,
	type SettingItemId,
} from "../../../utils/settings-search/settings-search";

interface PermissionsSettingsProps {
	visibleItems?: SettingItemId[] | null;
}

function PermissionRowSkeleton() {
	return (
		<div className="flex items-center justify-between gap-6">
			<div className="min-w-0 flex-1 space-y-1.5">
				<Skeleton className="h-4 w-32" />
				<Skeleton className="h-3 w-64" />
			</div>
			<div className="flex items-center gap-3 shrink-0">
				<Skeleton className="h-5 w-16 rounded-full" />
				<Skeleton className="h-8 w-32" />
			</div>
		</div>
	);
}

export function PermissionsSettings({
	visibleItems,
}: PermissionsSettingsProps) {
	const { t } = useLingui();
	const { data: status, isLoading } =
		electronTrpc.permissions.getStatus.useQuery(undefined, {
			refetchInterval: 2000,
		});

	const requestFDA =
		electronTrpc.permissions.requestFullDiskAccess.useMutation();
	const requestA11y =
		electronTrpc.permissions.requestAccessibility.useMutation();
	const requestMicrophone =
		electronTrpc.permissions.requestMicrophone.useMutation();
	const requestAppleEvents =
		electronTrpc.permissions.requestAppleEvents.useMutation();
	const requestLocalNetwork =
		electronTrpc.permissions.requestLocalNetwork.useMutation();

	return (
		<div className="p-6 max-w-4xl w-full mx-auto">
			<div className="mb-8">
				<h2 className="text-xl font-semibold">
					<Trans>Permissions</Trans>
				</h2>
				<p className="text-sm text-muted-foreground mt-1">
					<Trans>Grant the OS permissions Paradev needs.</Trans>
				</p>
			</div>

			<div className="space-y-6">
				{isLoading ? (
					<>
						<PermissionRowSkeleton />
						<PermissionRowSkeleton />
						<PermissionRowSkeleton />
					</>
				) : (
					<>
						{isItemVisible(
							SETTING_ITEM_ID.PERMISSIONS_FULL_DISK_ACCESS,
							visibleItems,
						) && (
							<PermissionRow
								label={t({
									message: "Full Disk Access",
								})}
								description={t({
									message:
										"Persistent access to Documents, Downloads, Desktop, and iCloud.",
								})}
								granted={status?.fullDiskAccess}
								onRequest={() => requestFDA.mutate()}
							/>
						)}

						{isItemVisible(
							SETTING_ITEM_ID.PERMISSIONS_ACCESSIBILITY,
							visibleItems,
						) && (
							<PermissionRow
								label={t({
									message: "Accessibility",
								})}
								description={t({
									message:
										"Send keystrokes, manage windows, and control other applications.",
								})}
								granted={status?.accessibility}
								onRequest={() => requestA11y.mutate()}
							/>
						)}

						{isItemVisible(
							SETTING_ITEM_ID.PERMISSIONS_MICROPHONE,
							visibleItems,
						) && (
							<PermissionRow
								label={t({
									message: "Microphone",
								})}
								description={t({
									message: "Use voice transcription and push-to-talk features.",
								})}
								granted={status?.microphone}
								onRequest={() => requestMicrophone.mutate()}
							/>
						)}

						{isItemVisible(
							SETTING_ITEM_ID.PERMISSIONS_APPLE_EVENTS,
							visibleItems,
						) && (
							<PermissionRow
								label={t({
									message: "Automation",
								})}
								description={t({
									message:
										"Run terminal commands and interact with other applications.",
								})}
								granted={undefined}
								onRequest={() => requestAppleEvents.mutate()}
							/>
						)}

						{isItemVisible(
							SETTING_ITEM_ID.PERMISSIONS_LOCAL_NETWORK,
							visibleItems,
						) && (
							<PermissionRow
								label={t({
									message: "Local Network",
								})}
								description={t({
									message:
										"Discover and connect to development servers on your network.",
								})}
								granted={undefined}
								onRequest={() => requestLocalNetwork.mutate()}
							/>
						)}

						{isItemVisible(
							SETTING_ITEM_ID.PERMISSIONS_NOTIFICATIONS,
							visibleItems,
						) && <NotificationPermissionRow />}
					</>
				)}
			</div>
		</div>
	);
}
