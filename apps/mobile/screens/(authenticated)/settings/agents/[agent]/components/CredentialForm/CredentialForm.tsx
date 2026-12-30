import { Trans, useLingui } from "@lingui/react/macro";
import { SETUP_TOKEN_COMMAND } from "@superset/shared/agent-credentials";
import * as Clipboard from "expo-clipboard";
import { Copy } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { openUrl } from "@/lib/open-url";
import type { SignInAgent } from "@/screens/(authenticated)/utils/signInAgents";

export type CredentialKind = "subscription" | "api_key";

export function CredentialForm({
	kind,
	apiKey,
	saving,
	error,
	onSubmit,
}: {
	kind: CredentialKind;
	apiKey: SignInAgent["apiKey"];
	saving: boolean;
	error: string | null;
	onSubmit: (value: string) => void;
}) {
	const { t } = useLingui();
	const [value, setValue] = useState("");
	const token = kind === "subscription";
	const submit = () => {
		if (saving || !value.trim()) return;
		onSubmit(value);
	};
	return (
		<View className="gap-4">
			{token ? (
				<>
					<Text>
						<Trans>
							Run this in a terminal, then paste the token it prints:
						</Trans>
					</Text>
					<View className="flex-row items-center rounded-xl bg-muted pl-4">
						<Text selectable className="flex-1 py-3 font-mono">
							{SETUP_TOKEN_COMMAND}
						</Text>
						<Button
							variant="ghost"
							size="icon"
							className="size-11"
							accessibilityLabel={t({ message: "Copy command" })}
							onPress={() => void Clipboard.setStringAsync(SETUP_TOKEN_COMMAND)}
						>
							<Icon as={Copy} className="size-4 text-muted-foreground" />
						</Button>
					</View>
				</>
			) : null}
			<Input
				accessibilityLabel={
					token ? t({ message: "Token" }) : t({ message: "API key" })
				}
				autoCapitalize="none"
				autoComplete="off"
				autoCorrect={false}
				className="h-12"
				editable={!saving}
				importantForAutofill="no"
				onChangeText={setValue}
				onSubmitEditing={submit}
				placeholder={token ? "sk-ant-oat01-…" : apiKey.placeholder}
				returnKeyType="done"
				secureTextEntry
				spellCheck={false}
				textContentType="none"
				value={value}
			/>
			{error ? (
				<Text
					className="text-sm text-destructive"
					accessibilityLiveRegion="polite"
				>
					{error}
				</Text>
			) : null}
			<Button
				className="h-auto min-h-12"
				disabled={saving || !value.trim()}
				onPress={submit}
			>
				{saving ? <ActivityIndicator size="small" /> : null}
				<Text>
					{saving ? t({ message: "Saving…" }) : t({ message: "Save" })}
				</Text>
			</Button>
			<Text variant="muted">
				<Trans>We check it with the provider before we save it.</Trans>
			</Text>
			{token ? null : (
				<Button
					variant="link"
					className="h-auto min-h-11 self-start px-0"
					onPress={() => openUrl(apiKey.keysUrl)}
				>
					<Text>
						<Trans>Get a key</Trans>
					</Text>
				</Button>
			)}
		</View>
	);
}
