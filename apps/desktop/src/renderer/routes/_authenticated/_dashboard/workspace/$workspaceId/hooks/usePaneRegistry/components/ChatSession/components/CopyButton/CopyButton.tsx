import type { ComponentProps } from "react";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";
import { CopyControl } from "./components/CopyControl";

export function CopyButton(
	props: Omit<ComponentProps<typeof CopyControl>, "clipboard">,
) {
	const clipboard = useCopyToClipboard(1500);
	return <CopyControl {...props} clipboard={clipboard} />;
}
