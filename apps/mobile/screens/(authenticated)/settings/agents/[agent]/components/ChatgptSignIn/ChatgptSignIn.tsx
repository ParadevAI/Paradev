import { Trans, useLingui } from "@lingui/react/macro";
import { CHATGPT_SECURITY_SETTINGS } from "@superset/shared/agent-credentials";
import { ArrowUpRight } from "lucide-react-native";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { openUrl } from "@/lib/open-url";

export function ChatgptSignIn({
	userCode,
	starting,
	failure,
	onStart,
	onOpenSignInPage,
}: {
	userCode: string | null;
	starting: boolean;
	failure: string | null;
	onStart: () => void;
	onOpenSignInPage: () => void;
}) {
	const { t } = useLingui();
	return (
		<View className="gap-4">
			{userCode ? (
				<>
					<Text>
						<Trans>Enter this code on the ChatGPT sign-in page:</Trans>
					</Text>
					<Text
						selectable
						className="rounded-xl bg-muted py-4 text-center font-mono text-3xl font-semibold tracking-widest"
					>
						{userCode}
					</Text>
					<Button className="h-auto min-h-12" onPress={onOpenSignInPage}>
						<Text className="shrink text-center">
							<Trans>Copy code and open sign-in page</Trans>
						</Text>
						<Icon
							as={ArrowUpRight}
							className="size-4 text-primary-foreground"
						/>
					</Button>
					<View
						className="flex-row items-center justify-center gap-2"
						accessibilityLiveRegion="polite"
					>
						<ActivityIndicator size="small" />
						<Text variant="muted">
							<Trans>Waiting for approval…</Trans>
						</Text>
					</View>
				</>
			) : (
				<>
					{failure ? (
						<Text
							className="text-sm text-destructive"
							accessibilityLiveRegion="polite"
						>
							{failure}
						</Text>
					) : null}
					<Button
						className="h-auto min-h-12"
						disabled={starting}
						onPress={onStart}
					>
						{starting ? <ActivityIndicator size="small" /> : null}
						<Text className="shrink text-center">
							{failure
								? t({ message: "Start again" })
								: t({ message: "Sign in with ChatGPT" })}
						</Text>
					</Button>
				</>
			)}
			<View>
				<Text variant="muted">
					<Trans>
						If ChatGPT says device code sign-in is off, turn it on in ChatGPT
						settings and start again.
					</Trans>
				</Text>
				<Button
					variant="link"
					className="h-auto min-h-11 self-start px-0"
					onPress={() => openUrl(CHATGPT_SECURITY_SETTINGS)}
				>
					<Text className="shrink">
						<Trans>Open ChatGPT settings</Trans>
					</Text>
				</Button>
			</View>
		</View>
	);
}
