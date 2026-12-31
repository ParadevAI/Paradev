import { lazyPane } from "./utils/lazyPane";

export const ChangesListPane = lazyPane(() =>
	import("./components/ChangesListPane").then(
		(module) => module.ChangesListPane,
	),
);
export const CommentPane = lazyPane(() =>
	import("./components/CommentPane").then((module) => module.CommentPane),
);
export const DesktopPane = lazyPane(() =>
	import("./components/DesktopPane").then((module) => module.DesktopPane),
);
export const DiffPane = lazyPane(() =>
	import("./components/DiffPane").then((module) => module.DiffPane),
);
export const FilePane = lazyPane(() =>
	import("./components/FilePane").then((module) => module.FilePane),
);
export const FilePaneHeaderExtras = lazyPane(() =>
	import("./components/FilePane/components/FilePaneHeaderExtras").then(
		(module) => module.FilePaneHeaderExtras,
	),
);
export const FilesTreePane = lazyPane(() =>
	import("./components/FilesTreePane").then((module) => module.FilesTreePane),
);
export const MobilePane = lazyPane(() =>
	import("./components/MobilePane").then((module) => module.MobilePane),
);
export const PagePane = lazyPane(() =>
	import("./components/PagePane").then((module) => module.PagePane),
);
export const PagesListPane = lazyPane(() =>
	import("./components/PagesListPane").then((module) => module.PagesListPane),
);
export const PullRequestPane = lazyPane(() =>
	import("./components/PullRequestPane").then(
		(module) => module.PullRequestPane,
	),
);
export const ReviewPane = lazyPane(() =>
	import("./components/ReviewPane").then((module) => module.ReviewPane),
);
export const SubagentPane = lazyPane(() =>
	import("./components/SubagentPane").then((module) => module.SubagentPane),
);

const LAZY_PANES = [
	ChangesListPane,
	CommentPane,
	DesktopPane,
	DiffPane,
	FilePane,
	FilePaneHeaderExtras,
	FilesTreePane,
	MobilePane,
	PagePane,
	PagesListPane,
	PullRequestPane,
	ReviewPane,
	SubagentPane,
];

export function preloadLazyPanes(): void {
	for (const pane of LAZY_PANES) pane.preload();
}
