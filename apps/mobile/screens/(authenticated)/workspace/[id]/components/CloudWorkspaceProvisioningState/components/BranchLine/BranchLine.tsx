import { GitBranch } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

export function BranchLine({ branch }: { branch: string }) {
	if (!branch) return null;
	return (
		<View className="flex-row items-center gap-1.5">
			<Icon
				as={GitBranch}
				className="text-muted-foreground/80 size-3 shrink-0"
				strokeWidth={2}
			/>
			<Text
				className="text-muted-foreground shrink font-mono text-xs"
				numberOfLines={1}
			>
				{branch}
			</Text>
		</View>
	);
}
