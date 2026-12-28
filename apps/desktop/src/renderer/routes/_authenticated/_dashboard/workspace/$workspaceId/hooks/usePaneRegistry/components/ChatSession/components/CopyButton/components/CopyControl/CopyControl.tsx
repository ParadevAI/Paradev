import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { Check, CircleAlert, Copy } from "lucide-react";
import type { useCopyToClipboard } from "renderer/hooks/useCopyToClipboard";

import "./CopyControl.css";

export function CopyControl({
	className,
	iconClassName = "size-3.5",
	label,
	text,
	showLabel,
	clipboard,
}: {
	className?: string;
	iconClassName?: string;
	label: string;
	text: string;
	showLabel?: boolean;
	clipboard: ReturnType<typeof useCopyToClipboard>;
}) {
	const { t } = useLingui();
	const { copied, failed, copyToClipboard } = clipboard;
	const status = copied
		? t({ message: "Copied" })
		: failed
			? t({ message: "Copy failed" })
			: label;
	const Icon = copied ? Check : failed ? CircleAlert : Copy;
	return (
		<button
			aria-label={status}
			data-chat-copy={copied || failed ? "feedback" : "ready"}
			aria-live="polite"
			title={status}
			className={cn(
				"inline-flex items-center gap-1.5 rounded p-1 text-muted-foreground/60 transition-colors hover:bg-secondary hover:text-foreground",
				showLabel && "text-xs text-muted-foreground",
				className,
				copied && "text-foreground",
				failed && "text-destructive",
			)}
			onClick={() =>
				copyToClipboard(text).catch((error: unknown) => {
					console.error("[chat] copy failed", error);
				})
			}
			type="button"
		>
			<Icon className={iconClassName} />
			{showLabel && status}
		</button>
	);
}
