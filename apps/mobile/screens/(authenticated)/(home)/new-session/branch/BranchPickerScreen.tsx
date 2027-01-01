import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans, useLingui } from "@lingui/react/macro";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { HeaderToolbar } from "@/lib/navigation";
import { posthog } from "@/lib/posthog";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";
import { useBranchOptions } from "./hooks/useBranchOptions";

function BranchRow({
	name,
	isSelected,
	onPress,
}: {
	name: string;
	isSelected: boolean;
	onPress: () => void;
}) {
	const theme = useTheme();
	return (
		<Pressable
			className="flex-row items-center gap-2 py-2.5"
			onPress={onPress}
			ph-label="new-session-branch-row"
		>
			<Text
				className="flex-1 text-sm"
				numberOfLines={1}
				style={{ color: theme.foreground }}
			>
				{name}
			</Text>
			{isSelected ? (
				<Ionicons name="checkmark-circle" size={18} color={theme.primary} />
			) : null}
		</Pressable>
	);
}

export function BranchPickerScreen() {
	const { t } = useLingui();
	const router = useRouter();
	const theme = useTheme();
	const insets = useSafeAreaInsets();
	const [query, setQuery] = useState("");
	const params = useLocalSearchParams<{
		projectId?: string;
		machineId?: string;
		repositoryId?: string;
		defaultBranch?: string;
	}>();
	const baseBranch = useNewSessionPreferencesStore((state) => state.baseBranch);
	const setBaseBranch = useNewSessionPreferencesStore(
		(state) => state.setBaseBranch,
	);

	const isCloud = !!params.repositoryId;
	const trimmedQuery = query.trim();
	const { defaultBranch, branches, answer, retry } = useBranchOptions({
		repositoryId: params.repositoryId || null,
		repositoryDefault: params.defaultBranch || null,
		projectId: params.projectId || null,
		machineId: params.machineId || null,
		query: trimmedQuery,
	});

	const selectAndClose = (branch: string | null) => {
		setBaseBranch(branch);
		posthog.capture("new_session_branch_selected", {
			is_default_branch: branch === null,
		});
		router.back();
	};

	return (
		<>
			{/* A cloud session opens this from the cloud settings sheet, which has a back button. */}
			{isCloud ? null : (
				<HeaderToolbar placement="left">
					<HeaderToolbar.Button
						icon="close"
						accessibilityLabel={t({ message: "Close" })}
						onPress={() => router.back()}
					/>
				</HeaderToolbar>
			)}
			{/* The formSheet's content wrapper special-cases its direct subviews:
			    it expects [header, ScrollView] and sizes the ScrollView to the
			    remainder (react-native-screens RNSScreenContentWrapper). Any
			    other shape gets the ScrollView pinned over the whole sheet. The
			    header needs collapsable={false} so RN view flattening doesn't
			    remove it from the native hierarchy. */}
			<View collapsable={false} className="bg-background px-6 pb-2 pt-3">
				<View className="relative justify-center">
					<View className="absolute left-3 z-10">
						<Ionicons name="search" size={16} color={theme.mutedForeground} />
					</View>
					<Input
						autoCapitalize="none"
						autoCorrect={false}
						className="rounded-full pl-9"
						onChangeText={setQuery}
						placeholder={t({
							message: "Branches...",
						})}
						value={query}
					/>
				</View>
			</View>
			<ScrollView
				className="bg-background"
				contentContainerStyle={{
					paddingBottom: insets.bottom + 8,
					paddingHorizontal: 24,
				}}
				keyboardShouldPersistTaps="handled"
			>
				{defaultBranch ? (
					<>
						<Text
							className="pb-1 pt-3 text-sm font-semibold"
							style={{ color: theme.mutedForeground }}
						>
							<Trans>Default</Trans>
						</Text>
						<BranchRow
							name={defaultBranch}
							isSelected={baseBranch === null || baseBranch === defaultBranch}
							onPress={() => selectAndClose(null)}
						/>
					</>
				) : null}
				{branches.length > 0 ? (
					<Text
						className="pb-1 pt-3 text-sm font-semibold"
						style={{ color: theme.mutedForeground }}
					>
						{trimmedQuery || isCloud
							? t({ message: "Branches" })
							: t({ message: "Recents" })}
					</Text>
				) : null}
				{branches.map((branch) => (
					<BranchRow
						key={branch}
						name={branch}
						isSelected={baseBranch === branch}
						onPress={() => selectAndClose(branch)}
					/>
				))}
				{answer === "loading" ? (
					<View className="items-center py-6">
						<Spinner size="small" />
					</View>
				) : null}
				{answer === "failed" ? (
					<LoadFailedNotice
						message={t({ message: "Could not load branches" })}
						onRetry={retry}
					/>
				) : null}
				{answer === "answered" && !defaultBranch && branches.length === 0 ? (
					<Text
						className="py-6 text-center text-sm"
						style={{ color: theme.mutedForeground }}
					>
						<Trans>No branches found</Trans>
					</Text>
				) : null}
			</ScrollView>
		</>
	);
}
