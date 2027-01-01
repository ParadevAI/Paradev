import Ionicons from "@expo/vector-icons/Ionicons";
import { useLingui } from "@lingui/react/macro";
import { splitModelCatalog } from "@superset/shared/agent-models";
import { Pressable } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { OptionRow } from "@/screens/(authenticated)/components/OptionRow";
import { SectionLabel } from "@/screens/(authenticated)/components/SectionLabel";
import type { AgentLaunchPreferences } from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";

export function AgentOptionsList({
	models,
	model,
	efforts,
	effort,
	onPickModel,
	onPickEffort,
	onOpenGroup,
}: Pick<AgentLaunchPreferences, "models" | "model" | "efforts" | "effort"> & {
	onPickModel: (id: string) => void;
	onPickEffort: (id: string) => void;
	onOpenGroup: (group: string) => void;
}) {
	const { t } = useLingui();
	const theme = useTheme();
	const { inline, groups } = splitModelCatalog(models ?? []);

	return (
		<>
			{models !== undefined ? (
				<>
					<SectionLabel label={t({ message: "Model" })} />
					{inline.map((option) => (
						<OptionRow
							key={option.id}
							label={option.label}
							isSelected={option.id === model?.id}
							onPress={() => onPickModel(option.id)}
							phLabel="new-session-model-row"
						/>
					))}
					{groups.map((group) => (
						<Pressable
							key={group}
							onPress={() => onOpenGroup(group)}
							className="flex-row items-center gap-2.5 py-2.5"
							ph-label="new-session-model-group-row"
						>
							<Text
								className="flex-1 text-sm font-medium"
								style={{ color: theme.foreground }}
							>
								{group}
							</Text>
							{model?.group === group ? (
								<>
									<Text
										className="text-sm"
										style={{ color: theme.mutedForeground }}
									>
										{model.label}
									</Text>
									<Ionicons
										name="checkmark-circle"
										size={18}
										color={theme.primary}
									/>
								</>
							) : null}
							<Ionicons
								name="chevron-forward"
								size={16}
								color={theme.mutedForeground}
							/>
						</Pressable>
					))}
				</>
			) : null}
			{efforts.length > 0 ? (
				<>
					<SectionLabel label={t({ message: "Effort" })} />
					{efforts.map((option) => (
						<OptionRow
							key={option.id}
							label={option.label}
							isSelected={option.id === effort?.id}
							onPress={() => onPickEffort(option.id)}
							phLabel="new-session-effort-row"
						/>
					))}
				</>
			) : null}
		</>
	);
}
