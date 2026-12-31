import { Trans } from "@lingui/react/macro";
import { View } from "react-native";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import type { ShareLoad } from "../../types";

export function ShareLoadNotice({
	load,
	failedMessage,
}: {
	load: ShareLoad;
	failedMessage: string;
}) {
	return (
		<View className="items-center gap-3 py-8">
			{load.state === "failed" ? (
				<>
					<Text className="text-muted-foreground text-center text-sm">
						{failedMessage}
					</Text>
					<Button size="sm" variant="secondary" onPress={load.retry}>
						<Text>
							<Trans>Try again</Trans>
						</Text>
					</Button>
				</>
			) : (
				<Spinner />
			)}
		</View>
	);
}
