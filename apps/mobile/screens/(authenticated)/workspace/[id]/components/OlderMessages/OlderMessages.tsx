import { useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { ChatNotice } from "../ChatNotice";

/** The tallest `ChatNotice` of one line, the one with a button. */
const SLOT = { minHeight: 48, justifyContent: "center" } as const;

/**
 * What a chat shows above its first row while it has older messages. The list
 * does not keep its place on a phone when its header changes height, so the
 * room stays once it was needed.
 */
export function OlderMessages({
	history,
	onRetryHistory,
	hasOlder,
	truncated,
	page,
}: {
	history: "loaded" | "retrying" | "failed";
	onRetryHistory: () => void;
	hasOlder: boolean;
	truncated: boolean;
	page: { loading: boolean; failed: boolean; retry: () => void };
}) {
	const { t } = useLingui();
	const needed = hasOlder || truncated || history !== "loaded";
	const [kept, setKept] = useState(needed);
	if (needed && !kept) setKept(true);
	if (!needed && !kept) return null;

	const failed = history === "loaded" ? page.failed : history === "failed";
	const loading = history === "loaded" ? page.loading : history === "retrying";
	return (
		<View style={SLOT}>
			{failed || loading ? (
				<ChatNotice
					action={t({ message: "Couldn't load earlier messages. Retry" })}
					onRetry={history === "loaded" ? page.retry : onRetryHistory}
					retrying={loading}
				/>
			) : truncated ? (
				<Text className="text-muted-foreground px-4 pb-3 text-center text-xs">
					{t({
						message:
							"This chat is long, so only its latest part is shown. All of it opens once the workspace starts.",
					})}
				</Text>
			) : null}
		</View>
	);
}
