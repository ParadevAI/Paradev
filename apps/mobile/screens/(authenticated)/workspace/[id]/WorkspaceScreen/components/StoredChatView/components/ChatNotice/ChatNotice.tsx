import { ActivityIndicator, View } from "react-native";
import { Text } from "@/components/ui/text";
import { SystemLine } from "../../../../../components/SystemLine";
import { NoticeAction } from "./components/NoticeAction";

export function ChatNotice({
	message,
	action,
	retrying = false,
	onRetry,
	secondaryAction,
	onSecondary,
	detail,
}: {
	message?: string;
	action?: string;
	retrying?: boolean;
	onRetry?: () => void;
	secondaryAction?: string;
	onSecondary?: () => void;
	detail?: string;
}) {
	return (
		<View className="min-h-10 items-center justify-center gap-1 py-2">
			{message ? <SystemLine tone="error">{message}</SystemLine> : null}
			{detail ? (
				<Text className="text-muted-foreground px-4 text-center font-mono text-[11px]">
					{detail}
				</Text>
			) : null}
			{retrying ? (
				<ActivityIndicator />
			) : (
				<View className="flex-row gap-2">
					{action && onRetry ? (
						<NoticeAction label={action} onPress={onRetry} />
					) : null}
					{secondaryAction && onSecondary ? (
						<NoticeAction label={secondaryAction} onPress={onSecondary} />
					) : null}
				</View>
			)}
		</View>
	);
}
