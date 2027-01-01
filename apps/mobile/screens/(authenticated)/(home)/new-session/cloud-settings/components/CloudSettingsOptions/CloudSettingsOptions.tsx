import Ionicons from "@expo/vector-icons/Ionicons";
import { useLingui } from "@lingui/react/macro";
import type { MachineSize } from "@superset/shared/billing";
import { View } from "react-native";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import type { MachineSizeOption } from "@/hooks/useMachineSizeOptions";
import { useTheme } from "@/hooks/useTheme";
import type { QueryAnswer } from "@/lib/query";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";
import { OptionRow } from "@/screens/(authenticated)/components/OptionRow";
import { SectionLabel } from "@/screens/(authenticated)/components/SectionLabel";

const WHOLE_VALUE = 0;

function Loading() {
	return (
		<View className="items-center py-6">
			<Spinner size="small" />
		</View>
	);
}

export function CloudSettingsOptions({
	branch,
	environments,
	environmentsRefusal,
	sizes,
	size,
	sizesFailed,
	canReset,
	onOpenBranches,
	onPickSize,
	onRetryEnvironments,
	onRetrySizes,
	onReset,
}: {
	/** Null without an environment, which the branch and the size belong to. */
	branch: string | null;
	environments: QueryAnswer;
	/** Why the plan does not allow environments; a retry does not help. */
	environmentsRefusal: string | null;
	/** Empty until the sizes load. */
	sizes: MachineSizeOption[];
	size: MachineSize | null;
	sizesFailed: boolean;
	canReset: boolean;
	onOpenBranches: () => void;
	onPickSize: (size: MachineSize) => void;
	onRetryEnvironments: () => void;
	onRetrySizes: () => void;
	onReset: () => void;
}) {
	const { t } = useLingui();
	const theme = useTheme();

	if (branch === null) {
		if (environments === "loading") return <Loading />;
		if (environments === "failed" && !environmentsRefusal)
			return (
				<LoadFailedNotice
					message={t({ message: "Could not load environments" })}
					onRetry={onRetryEnvironments}
				/>
			);
		return (
			<Text className="text-muted-foreground py-6 text-center text-sm">
				{environmentsRefusal ?? t({ message: "No environments yet." })}
			</Text>
		);
	}

	return (
		<>
			<ListRow
				label={t({ message: "Base branch" })}
				subtitle={branch}
				subtitleLines={WHOLE_VALUE}
				trailing={
					<Ionicons
						name="chevron-forward"
						size={18}
						color={theme.mutedForeground}
					/>
				}
				onPress={onOpenBranches}
			/>
			<SectionLabel label={t({ message: "Machine size" })} />
			{sizes.map((option) => (
				<OptionRow
					key={option.size}
					label={`${option.name} · ${option.spec}`}
					isSelected={option.size === size}
					onPress={() => onPickSize(option.size)}
					phLabel="new-session-machine-size-row"
				/>
			))}
			{sizes.length > 0 ? null : sizesFailed ? (
				<LoadFailedNotice
					message={t({ message: "Could not load machine sizes" })}
					onRetry={onRetrySizes}
				/>
			) : (
				<Loading />
			)}
			{canReset ? (
				<ListRow
					label={t({ message: "Reset to defaults" })}
					onPress={onReset}
					isLast
				/>
			) : null}
		</>
	);
}
