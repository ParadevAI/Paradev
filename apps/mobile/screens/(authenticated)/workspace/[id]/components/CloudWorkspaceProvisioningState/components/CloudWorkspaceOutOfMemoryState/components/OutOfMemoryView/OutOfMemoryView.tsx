import { Trans, useLingui } from "@lingui/react/macro";
import { MemoryStick } from "lucide-react-native";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { BranchLine } from "../../../BranchLine";
import { Frame } from "../../../Frame";
import { Heading } from "../../../Heading";

export function OutOfMemoryView({
	cloud,
	largestSize,
	restarting,
	retrying,
	onResize,
	onRestart,
	onRetry,
}: {
	cloud: Pick<CloudWorkspaceRow, "name" | "branch">;
	/** The plan offers nothing larger, so a restart is what frees the memory. */
	largestSize: boolean;
	restarting: boolean;
	retrying: boolean;
	onResize: () => void;
	onRestart: () => void;
	onRetry: () => void;
}) {
	const { t } = useLingui();

	return (
		<Frame icon={MemoryStick} iconClassName="text-destructive">
			<Heading
				title={t({
					message: "Out of memory",
					context: "machine pressure",
				})}
				name={cloud.name}
			/>
			<BranchLine branch={cloud.branch} />
			<Text className="text-muted-foreground max-w-[300px] text-center text-[13px] leading-relaxed">
				{largestSize ? (
					<Trans>The machine ran out of memory and stopped answering.</Trans>
				) : (
					<Trans>
						The machine ran out of memory and stopped answering. A larger size
						restarts it with more.
					</Trans>
				)}
			</Text>
			<View className="flex-row flex-wrap justify-center gap-2">
				<Button
					className="h-auto min-h-10"
					onPress={largestSize ? onRestart : onResize}
					disabled={restarting}
					accessibilityState={{ busy: restarting }}
				>
					{restarting ? <ActivityIndicator size={12} /> : null}
					<Text>
						{largestSize ? (
							<Trans>Restart</Trans>
						) : (
							<Trans>Change machine size</Trans>
						)}
					</Text>
				</Button>
				<Button
					className="h-auto min-h-10"
					variant="secondary"
					onPress={onRetry}
					disabled={retrying || restarting}
					accessibilityState={{ busy: retrying }}
				>
					{retrying ? <ActivityIndicator size={12} /> : null}
					<Text>
						<Trans>Try again</Trans>
					</Text>
				</Button>
			</View>
		</Frame>
	);
}
