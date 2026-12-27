import { PAGE_COMMENTS_RUNTIME_SOURCE } from "@superset/shared/page-comments-runtime";

export const PAGE_ID = "page_q4_onboarding";
export const PAGE_SLUG = "q4-onboarding-funnel-k3x9";
export const PAGE_TITLE = "Q4 onboarding funnel review";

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
<h1>${PAGE_TITLE}</h1>
<p class="muted">Northwind Labs, week of November 9, 2026</p>
<h2>What changed</h2>
<p>Activation rose from 31% to 38% after the setup checklist shipped.</p>
<ul>
<li>Create a workspace: 94% complete it.</li>
<li>Connect a repository: 22% of people stop here.</li>
<li>Run a first agent: up nine points.</li>
</ul>
<h2>Next steps</h2>
<p>Ship the read-only repository scope, then measure step two again in the week of December 7.</p>
<script>${PAGE_COMMENTS_RUNTIME_SOURCE}</script>
</body>
</html>`;

let pageUrl: string | null = null;

export function pageSrc(): string {
	pageUrl ??= URL.createObjectURL(new Blob([PAGE_HTML], { type: "text/html" }));
	return pageUrl;
}
