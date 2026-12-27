import type {
	CommentImage,
	CommentThread,
	ComposedImage,
	PageComment,
	PageCommentUser,
} from "@superset/shared/page-comments";
import {
	type CommentAnchor,
	type FrameRect,
	PAGE_COMMENTS_RUNTIME_SOURCE,
} from "@superset/shared/page-comments-runtime";
import {
	DIRECTORY,
	MANY_GRANTEES,
	ORGANIZATION,
} from "../../ShareAccess/fixtures";
import type {
	PageHeaderPage,
	PageHeaderVersion,
} from "../components/PageHeader";

/** The clock new comments in a story are stamped with. */
export const STORY_NOW = Date.parse("2026-12-04T18:30:00Z");

export const PRIYA: PageCommentUser = {
	id: "user-priya",
	name: "Priya Natarajan",
	image: null,
};
export const INES: PageCommentUser = {
	id: "user-ines",
	name: "Ines Duarte",
	image: null,
};
export const SAM: PageCommentUser = {
	id: "user-sam",
	name: "Sam Reyes",
	image: null,
};
export const THEO: PageCommentUser = {
	id: "user-theo",
	name: "Theo Okafor",
	image: null,
};

const svg = (body: string) =>
	`data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">${body}</svg>`,
	)}`;

const PHONE_SHOT = svg(
	'<rect width="320" height="200" fill="#eef2f7"/><rect x="110" y="14" width="100" height="172" rx="12" fill="#fff" stroke="#94a3b8"/><rect x="122" y="40" width="76" height="10" rx="3" fill="#1e293b"/><rect x="122" y="60" width="60" height="6" rx="3" fill="#94a3b8"/><rect x="122" y="150" width="96" height="20" rx="6" fill="#2563eb"/>',
);
const CHART_SHOT = svg(
	'<rect width="320" height="200" fill="#fff"/><path d="M30 170V30M30 170h270" stroke="#94a3b8" fill="none"/><path d="M40 150l50-30 50 10 50-50 50-20 50-30" stroke="#2563eb" stroke-width="4" fill="none"/>',
);

const image = (fileId: string, name: string, url: string): CommentImage => ({
	fileId,
	name,
	contentType: "image/png",
	url,
});

export const COMPOSED_IMAGES: ComposedImage[] = [
	["file-phone", "step-two-iphone-se.png", PHONE_SHOT],
	["file-chart", "activation-by-week.png", CHART_SHOT],
	["file-phone-2", "step-two-pixel-8.png", PHONE_SHOT],
	["file-chart-2", "activation-by-cohort.png", CHART_SHOT],
].map(([fileId, name, previewUrl]) => ({
	fileId: fileId as string,
	name: name as string,
	contentType: "image/png",
	previewUrl: previewUrl as string,
}));

let commentCount = 0;
function comment(
	author: PageCommentUser,
	at: string,
	body: string,
	attachments: CommentImage[] = [],
): PageComment {
	commentCount += 1;
	return {
		id: `comment-${commentCount}`,
		authorName: author.name,
		authorImage: author.image,
		authorKind: "human",
		authorUserId: author.id,
		agentLabel: null,
		body,
		attachments,
		createdAt: Date.parse(at),
	};
}

function agentComment(at: string, body: string): PageComment {
	commentCount += 1;
	return {
		id: `comment-${commentCount}`,
		authorName: "",
		authorImage: null,
		authorKind: "agent",
		authorUserId: null,
		agentLabel: "Claude",
		body,
		attachments: [],
		createdAt: Date.parse(at),
	};
}

const anchor = (
	path: string,
	text: string,
	offsetX = 0.5,
	offsetY = 0.5,
): CommentAnchor => ({
	path,
	tag: path.split(" > ").at(-1)?.split(":")[0] ?? "p",
	text,
	offsetX,
	offsetY,
});

/** The page version the stories serve. */
export const SERVED_VERSION = 4;

export const THREAD_HEADLINE: CommentThread = {
	id: "thread-headline",
	anchor: anchor("h1:nth-of-type(1)", "Onboarding funnel review", 0.7),
	comments: [
		comment(
			INES,
			"2026-12-03T17:12:00Z",
			"Can we lead with the activation number instead? It is the one the board asks about.",
		),
	],
	resolved: false,
	version: SERVED_VERSION,
	createdByUserId: INES.id,
};

export const THREAD_REPLIES: CommentThread = {
	id: "thread-replies",
	anchor: anchor(
		"p:nth-of-type(2)",
		"Activation rose from 31% to 38% after the checklist shipped.",
		0.35,
	),
	comments: [
		comment(
			SAM,
			"2026-12-02T15:04:00Z",
			"Where does the 38% come from? The dashboard shows 36% for the same week.",
		),
		comment(
			PRIYA,
			"2026-12-02T15:20:00Z",
			"The dashboard counts invited seats. This counts workspace creators only.",
		),
		agentComment(
			"2026-12-02T15:21:00Z",
			"I re-ran the query with creators only: 38.2% for November 9 to 15. I added the definition as a footnote under the chart.",
		),
		comment(SAM, "2026-12-02T16:02:00Z", "That explains it. Thanks."),
		comment(
			INES,
			"2026-12-03T09:40:00Z",
			"Can the footnote also say which plan tiers are in the sample?",
		),
	],
	resolved: false,
	version: SERVED_VERSION,
	createdByUserId: SAM.id,
};

export const THREAD_LONG: CommentThread = {
	id: "thread-long",
	anchor: anchor(
		"ul:nth-of-type(1) > li:nth-of-type(2)",
		"Step two (connect a repository) loses 22% of people.",
		0.1,
	),
	comments: [
		comment(
			THEO,
			"2026-11-30T21:45:00Z",
			"Three things could explain the drop at this step, and I do not think the page separates them yet.\n\nFirst, people on GitHub Enterprise cannot finish the OAuth flow without an admin, so they leave and come back days later. Those are counted as drop-offs here.\n\nSecond, the repository picker loads every repository before it shows any. For an account with 2,000 repositories that is about nine seconds of a blank list.\n\nThird, the copy asks for write access before it says why. A read-only first step, with the write scope asked for at the first push, would tell us which of these matters most.",
		),
	],
	resolved: false,
	version: SERVED_VERSION,
	createdByUserId: THEO.id,
};

export const THREAD_REMOVAL: CommentThread = {
	id: "thread-removal",
	anchor: anchor(
		"p:nth-of-type(3)",
		"Numbers before November are from the old event pipeline.",
		0.85,
	),
	intent: "delete",
	comments: [comment(PRIYA, "2026-12-03T18:01:00Z", "Delete this")],
	resolved: false,
	version: SERVED_VERSION,
	createdByUserId: PRIYA.id,
};

export const THREAD_IMAGES: CommentThread = {
	id: "thread-images",
	anchor: anchor("h2:nth-of-type(2)", "Next steps", 0.9),
	comments: [
		comment(
			SAM,
			"2026-12-03T11:30:00Z",
			"The step-two screen clips on small phones. Two captures from this morning.",
			[
				image("file-phone", "step-two-iphone-se.png", PHONE_SHOT),
				image("file-chart", "activation-by-week.png", CHART_SHOT),
			],
		),
	],
	resolved: false,
	version: SERVED_VERSION,
	createdByUserId: SAM.id,
};

export const THREAD_RESOLVED: CommentThread = {
	id: "thread-resolved",
	anchor: anchor("h2:nth-of-type(1)", "What changed"),
	comments: [
		comment(INES, "2026-11-28T10:15:00Z", 'Typo in the heading: "chagned".'),
		comment(PRIYA, "2026-11-28T10:32:00Z", "Fixed in version 4."),
	],
	resolved: true,
	version: 3,
	createdByUserId: INES.id,
};

/** Written against a table that version 4 no longer has, so it has no pin. */
export const THREAD_OLD_VERSION: CommentThread = {
	id: "thread-old-version",
	anchor: anchor("table:nth-of-type(1)", "Weekly cohort table"),
	comments: [
		comment(
			THEO,
			"2026-11-24T14:00:00Z",
			"The week of November 2 row is missing from this table.",
		),
	],
	resolved: false,
	version: 3,
	createdByUserId: THEO.id,
};

export const THREAD_POSTING: CommentThread = {
	id: "optimistic-0f3a9c",
	anchor: anchor("p:nth-of-type(1)", "Week of November 9, 2026"),
	comments: [
		{
			...comment(PRIYA, "2026-12-04T18:29:00Z", "Agreed, moving this up."),
			id: "optimistic-7be210",
		},
	],
	resolved: false,
	version: SERVED_VERSION,
	createdByUserId: PRIYA.id,
};

export const PAGE_THREADS: CommentThread[] = [
	THREAD_HEADLINE,
	THREAD_REPLIES,
	THREAD_LONG,
	THREAD_REMOVAL,
	THREAD_IMAGES,
	THREAD_RESOLVED,
	THREAD_OLD_VERSION,
];

export const PAGE_TITLE = "Onboarding funnel review";

const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${PAGE_TITLE}</title>
<style>
	body { margin: 0; padding: 40px 56px; max-width: 680px; background: #fff; color: #1f2328; font: 16px/1.6 system-ui, sans-serif; }
	h1 { margin: 0 0 4px; font-size: 28px; }
	h2 { margin: 32px 0 8px; font-size: 20px; }
	p, li { margin: 0 0 12px; }
	.muted { color: #656d76; }
</style>
</head>
<body>
<h1>Onboarding funnel review</h1>
<p class="muted">Week of November 9, 2026</p>
<h2>What changed</h2>
<p>Activation rose from 31% to 38% after the checklist shipped. Most of the gain is in teams of two to five people.</p>
<ul>
<li>Step one (create a workspace) holds at 94%.</li>
<li>Step two (connect a repository) loses 22% of people.</li>
<li>Step three (run a first agent) is up nine points.</li>
</ul>
<p>Numbers before November are from the old event pipeline. Activation is a workspace that runs an agent within seven days.</p>
<h2>Next steps</h2>
<p>Ship the read-only repository scope, then measure step two again in the week of December 7.</p>
<script>${PAGE_COMMENTS_RUNTIME_SOURCE}</script>
</body>
</html>`;

let pageUrl: string | null = null;
/** The sample page with the comment runtime in it, as a same-origin blob the frame can talk to. */
export function pageSrc(): string {
	pageUrl ??= URL.createObjectURL(new Blob([PAGE_HTML], { type: "text/html" }));
	return pageUrl;
}

const RECT: FrameRect = { top: 0, left: 0, width: 400, height: 24 };
/** Every thread pinned, for a panel shown without a page behind it. */
export const allPinned = (threads: CommentThread[]) =>
	threads.map((thread) => ({ id: thread.id, rect: RECT }));
/** As the frame reports version 4: the old-version thread's element is gone. */
export const pinnedOnServedVersion = (threads: CommentThread[]) =>
	threads.map((thread) => ({
		id: thread.id,
		rect: thread.id === THREAD_OLD_VERSION.id ? null : RECT,
	}));

export const never = () => new Promise<never>(() => {});

export const PAGE: PageHeaderPage = {
	id: "page-onboarding-funnel",
	title: PAGE_TITLE,
	url: "https://pages.example.com/northwind/onboarding-funnel-review",
	visibility: "org",
	createdByUserId: PRIYA.id,
	owner: {
		id: PRIYA.id,
		name: PRIYA.name,
		email: "priya@northwind.dev",
		image: null,
	},
	updatedAt: "2026-12-03T18:05:00Z",
	sharedVersion: null,
	latestVersion: SERVED_VERSION,
	servedVersion: SERVED_VERSION,
};

export const PAGE_VERSIONS: PageHeaderVersion[] = [
	{
		version: 4,
		label: null,
		createdAt: "2026-12-03T18:05:00Z",
		thumbnailUrl: CHART_SHOT,
	},
	{
		version: 3,
		label: "Before the checklist numbers",
		createdAt: "2026-11-27T16:40:00Z",
	},
	{ version: 2, label: null, createdAt: "2026-11-20T09:12:00Z" },
	{ version: 1, label: "First draft", createdAt: "2026-11-18T22:30:00Z" },
];

/** The data half of the header's `sharing` prop; a story adds the callbacks. */
export const PAGE_SHARING = {
	grantees: MANY_GRANTEES.slice(0, 3),
	organizationRole: "comment",
	directory: DIRECTORY,
	organizationName: ORGANIZATION,
	inviteNew: "allowed",
} as const;
