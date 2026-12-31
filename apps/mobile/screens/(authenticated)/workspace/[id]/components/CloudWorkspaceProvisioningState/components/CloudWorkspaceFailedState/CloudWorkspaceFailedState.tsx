import { Trans, useLingui } from "@lingui/react/macro";
import { useMutation } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react-native";
import { ActivityIndicator, Alert, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useCloudWorkspaceActions } from "@/hooks/useCloudWorkspaceActions";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { useSession } from "@/lib/auth/client";
import { errorCopy } from "@/lib/errors";
import { useUpgrade } from "@/lib/upgrade";
import { ArchiveWorkspaceButton } from "../ArchiveWorkspaceButton";
import { BranchLine } from "../BranchLine";
import { Frame } from "../Frame";
import { Heading } from "../Heading";
import { failureCopy } from "./utils/failureCopy";

/** Provisioning gave up and its sandbox is gone. Its creator can start it again; the API refuses anyone else. */
export function CloudWorkspaceFailedState({
	cloud,
}: {
	cloud: CloudWorkspaceRow;
}) {
	const { i18n, t } = useLingui();
	const { data: viewer } = useSession();
	const isOwner = !!viewer?.user.id && viewer.user.id === cloud.createdByUserId;
	const { retry } = useCloudWorkspaceActions();
	const { canManagePlan, openBillingSettings } = useUpgrade();
	const start = useMutation({
		networkMode: "always",
		mutationFn: () => retry(cloud.id),
		onError: (error) =>
			Alert.alert(t({ message: "Couldn't start workspace" }), errorCopy(error)),
	});
	const { reason, billing } = failureCopy(cloud.failureReason);
	const managesPlan = billing && canManagePlan;

	return (
		<Frame icon={AlertCircle} iconClassName="text-destructive">
			<Heading
				title={t({
					message: "Couldn't start workspace",
				})}
				name={cloud.name}
			/>
			<BranchLine branch={cloud.branch} />
			<View className="max-w-[300px] gap-1">
				{reason ? (
					<Text className="text-center text-[13px] leading-relaxed">
						{i18n._(reason)}
					</Text>
				) : null}
				<Text className="text-muted-foreground text-center text-[13px] leading-relaxed">
					{isOwner ? (
						<Trans>Nothing is running. Try again, or archive it.</Trans>
					) : (
						<Trans>Ask the owner to archive this workspace.</Trans>
					)}
				</Text>
			</View>
			{managesPlan ? (
				<Button className="h-auto min-h-10" onPress={openBillingSettings}>
					<Text>
						<Trans>Manage plan</Trans>
					</Text>
				</Button>
			) : null}
			{isOwner ? (
				<View className="flex-row flex-wrap justify-center gap-2">
					<Button
						className="h-auto min-h-10"
						variant={managesPlan ? "secondary" : "default"}
						onPress={() => start.mutate()}
						disabled={start.isPending}
						accessibilityState={{ busy: start.isPending }}
					>
						{start.isPending ? <ActivityIndicator size={12} /> : null}
						<Text>
							<Trans>Try again</Trans>
						</Text>
					</Button>
					<ArchiveWorkspaceButton
						workspaceId={cloud.id}
						ownerId={cloud.createdByUserId}
					/>
				</View>
			) : null}
		</Frame>
	);
}
