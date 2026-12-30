import { Textarea } from "@superset/ui/textarea";
import { useState } from "react";
import { LuArrowUp } from "react-icons/lu";

interface SidePanelComposerProps {
	placeholder: string;
	sendLabel: string;
	onSend: (text: string) => boolean | Promise<boolean>;
}

export function SidePanelComposer({
	placeholder,
	sendLabel,
	onSend,
}: SidePanelComposerProps) {
	const [text, setText] = useState("");
	const [isSending, setIsSending] = useState(false);
	const send = async () => {
		const words = text.trim();
		if (!words || isSending) return;
		setIsSending(true);
		if (await onSend(words)) setText("");
		setIsSending(false);
	};
	return (
		<div className="flex items-end gap-2 rounded-xl border border-border bg-background px-3 py-2">
			<Textarea
				value={text}
				rows={1}
				onChange={(event) => setText(event.target.value)}
				onKeyDown={(event) => {
					if (
						event.key === "Enter" &&
						!event.shiftKey &&
						!event.nativeEvent.isComposing
					) {
						event.preventDefault();
						void send();
					}
				}}
				placeholder={placeholder}
				aria-label={placeholder}
				className="min-h-6 flex-1 resize-none rounded-none border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
			/>
			<button
				type="button"
				aria-label={sendLabel}
				disabled={!text.trim() || isSending}
				onClick={() => void send()}
				className="flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-background disabled:opacity-30"
			>
				<LuArrowUp className="size-3.5" />
			</button>
		</div>
	);
}
