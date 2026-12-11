import { ActivityIndicator, View } from "react-native";
import { SystemLine } from "../../../../../components/SystemLine";
import { NoticeAction } from "./components/NoticeAction";

export function ChatNotice({
	message,
	action,
	retrying = false,
	onRetry,
	secondaryAction,
	onSecondary,
}: {
	message?: string;
	action?: string;
	retrying?: boolean;
	onRetry?: () => void;
	secondaryAction?: string;
	onSecondary?: () => void;
}) {
	return (
		<View className="min-h-10 items-center justify-center gap-1 py-2">
			{message ? <SystemLine tone="error">{message}</SystemLine> : null}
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
