import { Plural } from "@lingui/react/macro";
import { Pressable } from "react-native";
import { Text } from "@/components/ui/text";
import {
	activityStepCount,
	type ChatRow,
	lastToolCall,
	type WorkingState,
} from "../../../../utils/chatRows";
import { toolCallTitle } from "../../../../utils/toolCallTitle";
import { WorkingLine } from "../WorkingLine";

export function ActivityRow({
	rows,
	working,
	onPress,
}: {
	rows: ChatRow[];
	/** Set while one of these steps is live, and shown in place of the count. */
	working?: WorkingState;
	onPress: () => void;
}) {
	const count = activityStepCount(rows);
	const lastCall = lastToolCall(rows);
	const preview = lastCall && toolCallTitle(lastCall);
	return (
		<Pressable
			accessibilityRole="button"
			className="w-full flex-row items-center gap-1.5 py-0.5 active:opacity-60"
			hitSlop={6}
			onPress={onPress}
		>
			{working ? (
				<WorkingLine working={working} />
			) : (
				<Text className="text-muted-foreground text-[17px]">
					<Plural value={count} one="# step" other="# steps" />
				</Text>
			)}
			{preview ? (
				<Text
					className="text-muted-foreground/60 min-w-0 shrink text-[17px]"
					numberOfLines={1}
				>
					{preview}
				</Text>
			) : null}
		</Pressable>
	);
}
