import { CommentBody } from "renderer/components/CommentBody";
import { pages } from "../../fixtures";

export function PageViewer({ pageId }: { pageId: string }) {
	const page = pages.find((item) => item.id === pageId);
	if (!page) throw new Error("Missing page fixture");
	return (
		<div className="h-full overflow-y-auto p-6">
			<CommentBody body={`# ${page.title}\n\n${page.body}`} />
		</div>
	);
}
