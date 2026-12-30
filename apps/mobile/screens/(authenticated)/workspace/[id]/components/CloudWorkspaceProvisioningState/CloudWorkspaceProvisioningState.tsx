import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { AlertCircle, Archive, ArchiveRestore } from "lucide-react-native";
import { ActivityIndicator, Alert, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useCloudWorkspaceActions } from "@/hooks/useCloudWorkspaceActions";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { useSession } from "@/lib/auth/client";
import { useDelayElapsed } from "../../hooks/useDelayElapsed";
import { WorkspaceWaitState } from "../WorkspaceWaitState";
import { ArchiveWorkspaceButton } from "./components/ArchiveWorkspaceButton";
import { BranchLine } from "./components/BranchLine";
import { CloudWorkspaceFilesGoneState } from "./components/CloudWorkspaceFilesGoneState";
import { Frame } from "./components/Frame";
import { Heading } from "./components/Heading";
import { cloudWaitView } from "./utils/cloudWaitView";

/**
 * A warm sandbox is up in a second or two; the first ones after an image
 * rebuild pull the image and take tens of seconds. Past this, it is more
 * likely stuck than slow.
 */
const STUCK_AFTER_MS = 45_000;

/**
 * What a cloud workspace shows before its box answers. A box being made waits
 * like a waking one, as desktop opens the workspace at once with no start
 * screen; only a failure gets its own view.
 */
export function CloudWorkspaceProvisioningState({
	cloud,
	unreachable,
	wakeFailed = false,
	onRetry,
	retrying = false,
	waitLabel,
}: {
	cloud: CloudWorkspaceRow;
	/** The sandbox couldn't be woken or didn't answer; attempts continue. */
	unreachable: boolean;
	wakeFailed?: boolean;
	onRetry: () => void;
	retrying?: boolean;
	waitLabel?: string;
}) {
	const stuck = useDelayElapsed(true, STUCK_AFTER_MS);

	// A booting sandbox fails its first requests too; only a stuck one is unreachable.
	const view = cloudWaitView({
		status: cloud.status,
		failureReason: cloud.failureReason,
		unreachable,
		stuck,
		wakeFailed,
	});
	if (view === "archived") return <CloudWorkspaceArchivedState cloud={cloud} />;
	if (view === "files-gone")
		return <CloudWorkspaceFilesGoneState cloud={cloud} />;
	if (view === "failed") return <CloudWorkspaceFailedState cloud={cloud} />;
	if (view === "unreachable")
		return (
			<CloudWorkspaceUnreachableState
				cloud={cloud}
				onRetry={onRetry}
				retrying={retrying}
			/>
		);
	return <WorkspaceWaitState label={waitLabel} />;
}

function CloudWorkspaceArchivedState({ cloud }: { cloud: CloudWorkspaceRow }) {
	const { t } = useLingui();
	const { formatCompactRelativeTime } = useFormat();
	const { data: viewer } = useSession();
	const viewerId = viewer?.user.id;
	const { unarchive } = useCloudWorkspaceActions();

	return (
		<Frame icon={Archive} iconClassName="text-muted-foreground">
			<Heading
				title={cloud.name || t({ message: "Untitled workspace" })}
				name={
					cloud.deletedAt
						? t({
								message: `Archived · ${formatCompactRelativeTime(cloud.deletedAt)}`,
							})
						: t({ message: "Archived" })
				}
			/>
			{viewerId && viewerId === cloud.createdByUserId && (
				<Button
					onPress={() =>
						void unarchive(cloud.id).catch(() =>
							Alert.alert(t({ message: "Unarchive failed" })),
						)
					}
				>
					<Icon
						as={ArchiveRestore}
						className="text-primary-foreground size-4"
					/>
					<Text>
						<Trans>Unarchive</Trans>
					</Text>
				</Button>
			)}
		</Frame>
	);
}

/**
 * Provisioning gave up. The row is all that is left of the workspace — the
 * sandbox behind it was torn down when it failed — so the only thing to offer
 * is archiving it, which is also the only way to clear it from the list.
 */
function CloudWorkspaceFailedState({ cloud }: { cloud: CloudWorkspaceRow }) {
	const { t } = useLingui();
	const { data: viewer } = useSession();
	const isOwner = !!viewer?.user.id && viewer.user.id === cloud.createdByUserId;

	return (
		<Frame icon={AlertCircle} iconClassName="text-destructive">
			<Heading
				title={t({
					message: "Couldn't start workspace",
				})}
				name={cloud.name}
			/>
			<BranchLine branch={cloud.branch} />
			<Text className="text-muted-foreground max-w-[300px] text-center text-[13px] leading-relaxed">
				{isOwner ? (
					<Trans>Nothing is running. Archive it and create a new one.</Trans>
				) : (
					<Trans>Ask the owner to archive this workspace.</Trans>
				)}
			</Text>
			<ArchiveWorkspaceButton
				workspaceId={cloud.id}
				ownerId={cloud.createdByUserId}
			/>
		</Frame>
	);
}

/**
 * The row says ready but its sandbox won't wake or answer. Attempts keep
 * going behind this; one that never recovers is only cleared by removing it.
 */
function CloudWorkspaceUnreachableState({
	cloud,
	onRetry,
	retrying,
}: {
	cloud: CloudWorkspaceRow;
	onRetry: () => void;
	retrying: boolean;
}) {
	const { t } = useLingui();
	const { data: viewer } = useSession();
	const isOwner = !!viewer?.user.id && viewer.user.id === cloud.createdByUserId;

	return (
		<Frame icon={AlertCircle} iconClassName="text-destructive">
			<Heading
				title={t({ message: "Couldn't reach workspace" })}
				name={cloud.name}
			/>
			<BranchLine branch={cloud.branch} />
			<Text className="text-muted-foreground max-w-[300px] text-center text-[13px] leading-relaxed">
				{isOwner ? (
					<Trans>
						Still trying. If it keeps failing, archive it and create a new one.
					</Trans>
				) : (
					<Trans>Ask the owner to archive this workspace.</Trans>
				)}
			</Text>
			<View className="flex-row gap-2">
				<Button
					variant="secondary"
					onPress={onRetry}
					disabled={retrying}
					accessibilityState={{ busy: retrying }}
				>
					{retrying ? <ActivityIndicator size={12} /> : null}
					<Text>
						<Trans>Try again</Trans>
					</Text>
				</Button>
				<ArchiveWorkspaceButton
					workspaceId={cloud.id}
					ownerId={cloud.createdByUserId}
				/>
			</View>
		</Frame>
	);
}
