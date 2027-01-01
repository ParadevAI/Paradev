import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { useEnlargedText } from "@/hooks/useEnlargedText";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";
import { useAttentionLabel } from "../../hooks/useAttentionLabel";
import type { TerminalAttention } from "../../hooks/useHostTerminals/attention";
import { AttentionMark } from "../AttentionMark";
import { SECTION_LABEL, SECTION_LABEL_HIT_SLOP } from "../SectionLabel";

const ROW = cn(
	SECTION_LABEL.row,
	"bg-background flex-row items-center rounded-xl px-4",
);

interface ProjectGroupHeaderProps {
	name: string;
	/** Absent on the label of the projects in no section. */
	section?: {
		/** The workspaces in the section's projects. */
		count: number;
		collapsed: boolean;
		/** The most urgent state of the rows a collapsed section hides. */
		attention: TerminalAttention | null;
		onToggle: () => void;
	};
}

/** The label row of a section of projects, as desktop's sidebar labels one. */
export function ProjectGroupHeader({ name, section }: ProjectGroupHeaderProps) {
	const { t } = useLingui();
	const theme = useTheme();
	const { formatNumber } = useFormat();
	const attentionLabel = useAttentionLabel();
	const enlargedText = useEnlargedText();
	const label = (
		<Text
			accessibilityRole={section ? undefined : "header"}
			className={cn(SECTION_LABEL.label, "shrink")}
			numberOfLines={enlargedText ? undefined : 1}
		>
			{name}
		</Text>
	);
	if (!section) return <View className={ROW}>{label}</View>;
	const { count } = section;
	const Caret = section.collapsed ? ChevronRight : ChevronDown;
	return (
		// Default press behavior on purpose: the system context-menu lift owns
		// the hold animation, and custom press feedback fights it.
		<Pressable
			onPress={section.onToggle}
			accessibilityRole="button"
			accessibilityLabel={[
				name,
				t({
					message: plural(count, {
						one: "# workspace",
						other: "# workspaces",
					}),
				}),
				section.attention ? attentionLabel(section.attention) : null,
			]
				.filter(Boolean)
				.join(", ")}
			accessibilityState={{ expanded: !section.collapsed }}
			ph-label="project-group-header-toggle"
			hitSlop={SECTION_LABEL_HIT_SLOP}
			className={cn(ROW, "web:hover:opacity-80", enlargedText && "flex-wrap")}
		>
			{label}
			<Text className={cn(SECTION_LABEL.count, "ml-2")}>
				{formatNumber(count)}
			</Text>
			<View className="ml-1">
				<Caret size={12} color={theme.mutedForeground} strokeWidth={2.5} />
			</View>
			{section.attention ? (
				<View className="ml-2">
					<AttentionMark attention={section.attention} />
				</View>
			) : null}
		</Pressable>
	);
}
