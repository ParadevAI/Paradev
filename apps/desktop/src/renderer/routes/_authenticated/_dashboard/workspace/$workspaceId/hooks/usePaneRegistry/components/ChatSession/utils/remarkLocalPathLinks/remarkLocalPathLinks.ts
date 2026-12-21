export const LOCAL_PATH_PREFIX = "/__superset_local_path__/";

export const LOCAL_IMAGE_PREFIX = "/__superset_local_image__/";

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:(?!\d+(?::\d+)?$)/i;

interface MarkdownNode {
	type: string;
	url?: string;
	data?: { hName: string; hProperties: { title: string } };
	children?: MarkdownNode[];
}

function rewriteLocalPaths(node: MarkdownNode) {
	if (
		node.type === "image" &&
		node.url !== undefined &&
		!URL_SCHEME.test(node.url)
	) {
		// A span survives Streamdown's URL filter without nesting anchors in linked images.
		node.data = {
			hName: "span",
			hProperties: { title: LOCAL_IMAGE_PREFIX + node.url },
		};
		node.url = "";
		return;
	}
	if (
		node.type === "link" &&
		node.url &&
		!node.url.startsWith("#") &&
		(node.url.startsWith("file://") || !URL_SCHEME.test(node.url))
	) {
		node.url = LOCAL_PATH_PREFIX + encodeURIComponent(node.url);
	}
	for (const child of node.children ?? []) rewriteLocalPaths(child);
}

export function remarkLocalPathLinks() {
	return (tree: MarkdownNode) => rewriteLocalPaths(tree);
}
