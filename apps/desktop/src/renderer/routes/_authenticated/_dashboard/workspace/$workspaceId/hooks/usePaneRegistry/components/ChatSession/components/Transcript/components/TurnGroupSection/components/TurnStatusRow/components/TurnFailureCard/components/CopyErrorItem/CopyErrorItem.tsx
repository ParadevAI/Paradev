import { Trans } from "@lingui/react/macro";
import { DropdownMenuItem } from "@superset/ui/dropdown-menu";
import { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";

const COPIED_MS = 1500;

/** Keeps the menu open, so "Copied" can be seen. */
export function CopyErrorItem({ text }: { text: string }) {
	const { copied, copyToClipboard } = useCopyToClipboard(COPIED_MS);
	return (
		<DropdownMenuItem
			onSelect={(event) => {
				event.preventDefault();
				copyToClipboard(text).catch((error: unknown) => {
					console.error("[chat] could not copy the error", error);
				});
			}}
		>
			{copied ? <Trans>Copied</Trans> : <Trans>Copy error</Trans>}
		</DropdownMenuItem>
	);
}
