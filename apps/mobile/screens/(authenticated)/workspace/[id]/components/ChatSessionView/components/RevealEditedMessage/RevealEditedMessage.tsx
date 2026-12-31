import { useEffect, useRef } from "react";
import { Keyboard } from "react-native";
import { useConversation } from "@/components/ai-elements/conversation";

/** Keeps the message in view when its edit starts and the keyboard opens. */
export function RevealEditedMessage({
	editingId,
	index,
	top,
}: {
	editingId: string | undefined;
	index: number;
	top: number;
}) {
	const { reveal } = useConversation();
	const row = useRef({ index, top });
	row.current = { index, top };
	useEffect(() => {
		if (!editingId) return;
		const show = () => {
			if (row.current.index >= 0) reveal(row.current);
		};
		show();
		const shown = Keyboard.addListener("keyboardDidShow", show);
		return () => shown.remove();
	}, [editingId, reveal]);
	return null;
}
