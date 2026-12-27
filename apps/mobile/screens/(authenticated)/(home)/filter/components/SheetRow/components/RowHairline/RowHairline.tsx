import { StyleSheet, View } from "react-native";
import { LIST_GRID } from "@/screens/(authenticated)/(home)/utils/listGrid";

/** A row's bottom hairline across the full row, margin to margin; absolute so it adds no height. */
export function RowHairline() {
	return (
		<View
			pointerEvents="none"
			className="bg-border absolute bottom-0"
			style={{
				left: LIST_GRID.margin,
				right: LIST_GRID.margin,
				height: StyleSheet.hairlineWidth,
			}}
		/>
	);
}
