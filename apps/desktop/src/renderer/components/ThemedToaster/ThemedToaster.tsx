import { Toaster } from "@superset/ui/sonner";
import { createPortal } from "react-dom";
import { useTheme } from "renderer/stores/theme/store";

export function ThemedToaster() {
	const theme = useTheme();
	// A native browser view gives way only to layers outside the app root.
	return createPortal(
		<Toaster expand theme={theme?.type ?? "dark"} />,
		document.body,
	);
}
