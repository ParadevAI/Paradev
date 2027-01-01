import { msg } from "@lingui/core/macro";
import { isHtmlFile } from "shared/file-types";
import type { FileView } from "../../types";
import { HtmlPreviewView } from "./HtmlPreviewView";

export const htmlPreviewView: FileView = {
	id: "html-preview",
	label: msg({ message: "Preview" }),
	match: (filePath, meta) => !meta.isBinary && isHtmlFile(filePath),
	priority: "default",
	documentKind: "text",
	Renderer: HtmlPreviewView,
};
