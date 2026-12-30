import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import {
	CODE_BLOCK_PADDING,
	CodeBlockContent,
} from "@/components/ai-elements/code-block";
import { languageForPath } from "../../../utils/languageForPath";

/** A file's code with its cited line marked. Lines never wrap, so they share one height. */
export function FileCode({
	path,
	contents,
	line,
	onLineReady,
}: {
	path: string;
	contents: string;
	line: number | undefined;
	/** The cited line's distance from the top, once per file. */
	onLineReady: (y: number) => void;
}) {
	const [height, setHeight] = useState(0);
	const lineCount = useMemo(() => contents.split("\n").length, [contents]);
	const lineHeight = (height - CODE_BLOCK_PADDING * 2) / lineCount;
	const top =
		line !== undefined && lineHeight > 0
			? CODE_BLOCK_PADDING + (Math.min(line, lineCount) - 1) * lineHeight
			: null;

	const reported = useRef(false);
	useEffect(() => {
		if (top === null || reported.current) return;
		reported.current = true;
		onLineReady(top);
	}, [top, onLineReady]);

	return (
		<View onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
			{top !== null ? (
				<View
					className="absolute inset-x-0 bg-white/10"
					pointerEvents="none"
					style={{ top, height: lineHeight }}
				/>
			) : null}
			<CodeBlockContent
				code={contents}
				language={languageForPath(path)}
				showLineNumbers
			/>
		</View>
	);
}
