import { useLingui } from "@lingui/react/macro";
import { ActivityIndicator } from "react-native";
import { Text } from "@/components/ui/text";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";

export function RestartRow({
	name,
	state,
	onRestart,
	isLast,
}: {
	name: string;
	state: "offered" | "restarting" | "restarted";
	onRestart: () => void;
	isLast: boolean;
}) {
	const { t } = useLingui();
	const labels = {
		offered: t({ message: "Restart" }),
		restarting: t({ message: "Restarting…" }),
		restarted: t({ message: "Restarted" }),
	};
	return (
		<ListRow
			label={name}
			trailing={
				<>
					{state === "restarting" ? <ActivityIndicator size="small" /> : null}
					<Text
						variant={state === "offered" ? "default" : "muted"}
						className="font-medium"
					>
						{labels[state]}
					</Text>
				</>
			}
			onPress={state === "offered" ? onRestart : undefined}
			isLast={isLast}
		/>
	);
}
