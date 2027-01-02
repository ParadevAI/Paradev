"use client";

import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { showStatusMessage } from "../../stores/statusMessage";

const COPIED_RESET_MS = 2000;

interface CopyButtonProps {
	command: string;
	commandElementId: string;
	event?: "download_command_copied" | "home_command_copied";
	className?: string;
}

export function CopyButton({
	command,
	commandElementId,
	event = "home_command_copied",
	className,
}: CopyButtonProps) {
	const { t } = useLingui();
	const [copied, setCopied] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	useEffect(() => () => clearTimeout(timer.current), []);

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(command);
		} catch {
			const shown = document.getElementById(commandElementId);
			if (shown) getSelection()?.selectAllChildren(shown);
			return;
		}
		track(event, { source: commandElementId });
		setCopied(true);
		showStatusMessage(command.split("\n")[0] ?? command);
		clearTimeout(timer.current);
		timer.current = setTimeout(() => setCopied(false), COPIED_RESET_MS);
	};

	return (
		<button
			type="button"
			data-yank=""
			onClick={copy}
			aria-label={t({ message: "Copy command" })}
			aria-describedby={commandElementId}
			className={cn(
				"shrink-0 px-2 py-1 text-xs lowercase outline-none transition-colors hover:bg-foreground hover:text-background focus-visible:bg-brand focus-visible:text-black",
				copied ? "text-(color:--tty-green)" : "text-(color:--tty-dim)",
				className,
			)}
		>
			{copied ? t({ message: "Copied" }) : t({ message: "Copy" })}
		</button>
	);
}
