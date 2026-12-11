import type { ReactElement } from "react";
import { View } from "react-native";
import type { TextRow } from "../../hooks/useChatTranscript";

const MAX_ROWS = 40;

/**
 * A chat's newest rows, drawn while its list is hidden: LegendList shows a new
 * list only after its first layout. Short chats sit at the top and long ones at
 * the bottom, as the list draws them.
 */
export function RowsBeforeLayout({
	rows,
	renderRow,
	paddingTop,
	paddingBottom,
	paddingHorizontal,
}: {
	rows: readonly TextRow[];
	renderRow: (row: { item: TextRow; index: number }) => ReactElement;
	paddingTop: number;
	paddingBottom: number;
	paddingHorizontal: number;
}) {
	const start = Math.max(0, rows.length - MAX_ROWS);
	return (
		<View
			className="absolute inset-0 justify-end overflow-hidden"
			pointerEvents="none"
		>
			<View
				style={{
					minHeight: "100%",
					paddingTop,
					paddingBottom,
					paddingHorizontal,
				}}
			>
				{rows.slice(start).map((item, offset) => (
					<View key={item.row.key}>
						{renderRow({ item, index: start + offset })}
					</View>
				))}
			</View>
		</View>
	);
}
