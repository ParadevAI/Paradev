import type { ToolContent } from "@superset/chat/protocol";
import { TextContent } from "../TextContent";
import { DiffContent } from "./components/DiffContent";
import { TerminalContent } from "./components/TerminalContent";

export function ToolContentList({ items }: { items: readonly ToolContent[] }) {
	return items.map((content, index) => {
		const key = `${content.type}:${index}`;
		switch (content.type) {
			case "diff":
				return <DiffContent content={content} key={key} />;
			case "terminal":
				return <TerminalContent content={content} key={key} />;
			case "text":
				return <TextContent key={key} text={content.text} />;
			default:
				return null;
		}
	});
}
