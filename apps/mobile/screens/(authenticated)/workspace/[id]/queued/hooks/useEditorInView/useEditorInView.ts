import { useHeaderHeight } from "expo-router/react-navigation";
import { useRef } from "react";
import {
	Keyboard,
	type NativeScrollEvent,
	type NativeSyntheticEvent,
	type ScrollViewInstance,
	type ViewInstance,
} from "react-native";
import { editorScrollDelta } from "./utils/editorScrollDelta";

/** `automaticallyAdjustKeyboardInsets` clears only the text field, and measures it before the sheet grows. */
export function useEditorInView() {
	const headerHeight = useHeaderHeight();
	const scrollRef = useRef<ScrollViewInstance>(null);
	const offset = useRef(0);

	const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
		offset.current = event.nativeEvent.contentOffset.y;
	};

	const showEditor = (editor: ViewInstance) => {
		const keyboard = Keyboard.metrics();
		if (!keyboard) return;
		// Views measure from the sheet's top and the keyboard from the screen's, so only its height compares.
		scrollRef.current?.measureInWindow((_x, sheetTop, _width, sheetHeight) =>
			editor.measureInWindow((_editorX, top, _editorWidth, height) => {
				const delta = editorScrollDelta(
					{ top, bottom: top + height },
					{
						top: sheetTop + headerHeight,
						bottom: sheetTop + sheetHeight - keyboard.height,
					},
				);
				if (delta !== 0) {
					scrollRef.current?.scrollTo({ y: offset.current + delta });
				}
			}),
		);
	};

	return { scrollRef, onScroll, showEditor };
}
