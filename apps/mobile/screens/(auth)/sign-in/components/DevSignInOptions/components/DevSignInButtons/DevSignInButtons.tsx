import { useLingui } from "@lingui/react/macro";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";

export function DevSignInButtons({
	isLoading,
	error,
	onLocalAdmin,
	onEmail,
}: {
	isLoading: boolean;
	error: string | null;
	onLocalAdmin: () => void;
	onEmail: () => void;
}) {
	const { t } = useLingui();

	return (
		<View className="w-full items-center gap-2">
			<Button
				testID="dev-sign-in-button"
				onPress={onLocalAdmin}
				disabled={isLoading}
				variant="outline"
				size="lg"
				className="w-4/5 max-w-sm"
			>
				<Text>
					{isLoading
						? t({ message: "Signing in..." })
						: t({ message: "Sign in as Local Admin (dev)" })}
				</Text>
			</Button>
			<Button
				onPress={onEmail}
				disabled={isLoading}
				variant="outline"
				size="lg"
				className="w-4/5 max-w-sm"
			>
				<Text>
					{isLoading
						? t({ message: "Signing in..." })
						: t({ message: "Sign in with email (dev)" })}
				</Text>
			</Button>
			{error && (
				<Text className="text-center text-sm text-destructive">{error}</Text>
			)}
		</View>
	);
}
