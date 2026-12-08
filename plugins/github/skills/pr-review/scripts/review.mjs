#!/usr/bin/env node
// Posts a pull request review the same way every time: inline comments on the
// reviewed commit, one summary comment edited in place, resolved threads for
// fixed findings, and a check run carrying the score.
//
//   review.mjs context --pr <url|number> [--repo owner/name] [--head <sha>]
//   review.mjs post    --pr <url|number> --sha <sha> --review review.json
//
// Needs `gh` (authenticated) and Node 18+. No dependencies.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const SUMMARY_MARKER = "<!-- paradev_review_summary -->";
export const FINDING_MARKER = "<!-- paradev_review_finding";
const STATE_RE = /<!-- paradev_review_state:(\{.*?\}) -->/;
const FIX_FOOTER =
	"For each issue above, determine whether it is valid and should be fixed. If so, fix it directly.";
const SEVERITIES = ["P0", "P1", "P2"];
const IMPACTS = ["low", "medium", "high", "critical"];
const BADGE_COLOR = { P0: "d1242f", P1: "e16f24", P2: "bf8700" };

export const EXIT = { ok: 0, usage: 2, superseded: 3, skipped: 4 };

// ---------------------------------------------------------------- pure parts

/**
 * 5 with no findings; otherwise driven by the serious ones. Fitted to the
 * scores Greptile gave on real pull requests, so a gate written for those
 * keeps its meaning.
 */
export function scoreFor(findings) {
	if (findings.length === 0) return 5;
	if (findings.some((f) => f.severity === "P0")) return 0;
	const serious = findings.filter((f) => f.severity === "P1").length;
	if (serious <= 1) return 4;
	return Math.max(0, 5 - serious);
}

/** New-file line numbers a comment may anchor to, per hunk, from a patch. */
export function hunksOf(patch) {
	const hunks = [];
	let current = null;
	let line = 0;
	for (const row of (patch ?? "").split("\n")) {
		const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row);
		if (header) {
			current = new Set();
			hunks.push(current);
			line = Number(header[1]);
			continue;
		}
		if (!current || row.startsWith("\\")) continue;
		if (row.startsWith("-")) continue;
		current.add(line);
		line += 1;
	}
	return hunks;
}

/**
 * Where a finding can be attached. GitHub rejects a whole review when one
 * comment names a line outside the diff, so every anchor is settled here.
 */
export function anchorFor(finding, filesByPath) {
	const file = filesByPath.get(finding.path);
	if (!file) return { kind: "none" };
	const hunks = hunksOf(file.patch);
	const end = finding.line;
	const start = finding.startLine ?? end;
	const hunk = hunks.find((h) => h.has(end));
	if (!hunk) return { kind: "file" };
	if (start < end && hunk.has(start)) return { kind: "lines", start, end };
	return { kind: "line", end };
}

const escapeHtml = (text) =>
	text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");

const badge = (label, color) =>
	`<img alt="${label}" src="https://img.shields.io/badge/${label}-${color}" align="top">`;

const severityBadge = (finding) =>
	badge(finding.severity, BADGE_COLOR[finding.severity]) +
	(finding.security ? `&nbsp;${badge("Security", "8250df")}` : "");

export const lineRange = (finding) =>
	finding.startLine && finding.startLine < finding.line
		? `${finding.startLine}-${finding.line}`
		: `${finding.line}`;

/** A fence longer than any run of backticks inside the text it wraps. */
function fenceFor(text) {
	const longest = Math.max(
		4,
		...[...text.matchAll(/`+/g)].map((match) => match[0].length),
	);
	return "`".repeat(longest + 1);
}

export function renderInlineComment(finding) {
	const state = JSON.stringify({
		severity: finding.severity,
		security: Boolean(finding.security),
		title: finding.title,
	});
	const prompt = [
		"This is a comment left during a code review.",
		`Path: ${finding.path}`,
		`Line: ${lineRange(finding)}`,
		"",
		"Comment:",
		`**${finding.title}**`,
		"",
		finding.body.trim(),
		"",
		"---",
		"",
		FIX_FOOTER,
	].join("\n");
	const fence = fenceFor(prompt);
	return [
		`${FINDING_MARKER}:${state} -->`,
		`${severityBadge(finding)} **${finding.title}**`,
		"",
		finding.body.trim(),
		"",
		"<details><summary>Prompt To Fix With AI</summary>",
		"",
		`${fence}markdown`,
		prompt,
		fence,
		"</details>",
	].join("\n");
}

export function renderSummary({
	review,
	findings,
	score,
	reviews,
	repo,
	sha,
	commitTitle,
}) {
	const out = [SUMMARY_MARKER, "", `<h2>Confidence Score: ${score}/5</h2>`, ""];
	const impact = review.impact[0].toUpperCase() + review.impact.slice(1);
	out.push(`**[${impact} impact]** ${review.headline.trim()}`, "");
	out.push(review.verdict.trim(), "");
	if (review.checked?.length) {
		out.push("What we checked:", ...review.checked.map((c) => `- ${c}`), "");
	}
	if (findings.length > 0) {
		out.push("<h2>Findings</h2>", "");
		findings.forEach((finding, index) => {
			const link = finding.url ? ` <a href="${finding.url}">▶</a>` : "";
			out.push(
				`${index + 1}. ${severityBadge(finding)}&nbsp;**${finding.title}**${link}`,
			);
		});
		const prompt = [
			...findings.flatMap((finding, index) => [
				`### Issue ${index + 1}`,
				`${finding.path}:${lineRange(finding)}`,
				finding.body.trim(),
				"",
			]),
			"---",
			"",
			FIX_FOOTER,
		].join("\n");
		const fence = fenceFor(prompt);
		out.push(
			"",
			"<details><summary>Fix with agent prompt</summary>",
			"",
			`${fence}markdown`,
			prompt,
			fence,
			"",
			"</details>",
			"",
		);
	}
	out.push("<h3>Summary</h3>", "", review.summary.trim());
	if (review.changes?.length) {
		out.push("", ...review.changes.map((c) => `- ${c}`));
	}
	out.push("");
	if (review.diagram?.trim()) {
		out.push(
			"<h3>Diagram</h3>",
			"",
			"```mermaid",
			review.diagram.trim(),
			"```",
			"",
		);
	}
	const state = JSON.stringify({ score, sha, reviews });
	const title =
		commitTitle.length > 40 ? `${commitTitle.slice(0, 40)}...` : commitTitle;
	out.push(
		`<!-- paradev_review_state:${state} -->`,
		"",
		`<sub>Reviews (${reviews}) · Last reviewed commit: ["${escapeHtml(title)}"](https://github.com/${repo}/commit/${sha}) · Reviewed by [Paradev](https://paradev.com)</sub>`,
	);
	return out.join("\n");
}

export function checkFor({ score, findings, passScore, allowP2 = false }) {
	const counts = SEVERITIES.map((severity) => {
		const n = findings.filter((f) => f.severity === severity).length;
		return n > 0 ? `${n} ${severity}` : null;
	}).filter(Boolean);
	return {
		conclusion:
			score >= passScore ||
			(allowP2 && findings.every((f) => f.severity === "P2"))
				? "success"
				: "failure",
		title: `${score}/5 · ${counts.length ? counts.join(", ") : "no findings"}`,
	};
}

/**
 * The description as the author wrote it. Review bots append their own
 * summaries between marker comments, and a reviewer that reads those is no
 * longer reviewing independently.
 */
export function authorBody(body) {
	return (body ?? "")
		.replace(
			/<!--\s*This is an auto-generated[\s\S]*?(?:<!--\s*end of auto-generated[^>]*-->|$)/gi,
			"",
		)
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

export function validateReview(review) {
	const problems = [];
	const need = (ok, message) => ok || problems.push(message);
	need(
		IMPACTS.includes(review.impact),
		`impact must be one of ${IMPACTS.join(", ")}`,
	);
	for (const key of ["headline", "verdict", "summary"]) {
		need(
			typeof review[key] === "string" && review[key].trim(),
			`${key} is required`,
		);
	}
	need(Array.isArray(review.findings), "findings must be an array");
	for (const [index, finding] of (review.findings ?? []).entries()) {
		const at = `findings[${index}]`;
		need(
			SEVERITIES.includes(finding.severity),
			`${at}.severity must be P0, P1 or P2`,
		);
		for (const key of ["title", "body", "path"]) {
			need(
				typeof finding[key] === "string" && finding[key].trim(),
				`${at}.${key} is required`,
			);
		}
		need(
			Number.isInteger(finding.line) && finding.line > 0,
			`${at}.line must be a line number`,
		);
		need(
			finding.startLine == null ||
				(Number.isInteger(finding.startLine) &&
					finding.startLine <= finding.line),
			`${at}.startLine must not be after line`,
		);
	}
	need(
		review.resolved == null || Array.isArray(review.resolved),
		"resolved must be an array",
	);
	return problems;
}

/**
 * Every finding still open from an earlier review has to be either carried
 * (a finding names its threadId) or resolved. Otherwise a fixed finding stays
 * open on the pull request for ever, or a live one vanishes from the summary.
 */
export function unaccountedThreads(openThreads, review) {
	const named = new Set([
		...(review.resolved ?? []),
		...review.findings.map((f) => f.threadId).filter(Boolean),
	]);
	return openThreads.filter((thread) => !named.has(thread.threadId));
}

// ------------------------------------------------------------------- GitHub

function gh(args, input) {
	return execFileSync("gh", args, {
		input,
		encoding: "utf8",
		maxBuffer: 256 * 1024 * 1024,
		stdio: ["pipe", "pipe", "pipe"],
	});
}

const api = (path) => JSON.parse(gh(["api", path]));
const apiAll = (path) =>
	JSON.parse(gh(["api", "--paginate", "--slurp", path])).flat();
const send = (method, path, body) =>
	JSON.parse(
		gh(["api", "-X", method, path, "--input", "-"], JSON.stringify(body)),
	);
const graphql = (query, variables) =>
	JSON.parse(
		gh(
			["api", "graphql", "--input", "-"],
			JSON.stringify({ query, variables }),
		),
	).data;

export function parsePr(pr, repoFlag) {
	const url = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/.exec(pr ?? "");
	if (url) return { repo: url[1], number: Number(url[2]) };
	if (!/^\d+$/.test(pr ?? ""))
		throw new Error("--pr takes a pull request URL or number");
	const repo =
		repoFlag ??
		gh([
			"repo",
			"view",
			"--json",
			"nameWithOwner",
			"-q",
			".nameWithOwner",
		]).trim();
	return { repo, number: Number(pr) };
}

function viewer() {
	try {
		return api("user").login;
	} catch {
		return null;
	}
}

const THREADS_QUERY = `query($owner:String!,$name:String!,$number:Int!,$after:String){
  repository(owner:$owner,name:$name){pullRequest(number:$number){
    reviewThreads(first:100,after:$after){pageInfo{hasNextPage endCursor}
      nodes{id isResolved isOutdated path line startLine originalLine originalStartLine
        comments(first:30){nodes{databaseId url body author{login}}}}}}}}`;

function findingThreads({ repo, number }) {
	const [owner, name] = repo.split("/");
	const me = viewer();
	const threads = [];
	let after = null;
	do {
		const page = graphql(THREADS_QUERY, { owner, name, number, after })
			.repository.pullRequest.reviewThreads;
		threads.push(...page.nodes);
		after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
	} while (after);
	return threads.flatMap((thread) => {
		const [first, ...replies] = thread.comments.nodes;
		if (!first?.body.startsWith(FINDING_MARKER)) return [];
		if (me && first.author?.login !== me) return [];
		const state = /^<!-- paradev_review_finding:(\{.*?\}) -->/.exec(first.body);
		const meta = state ? JSON.parse(state[1]) : {};
		const body = first.body
			.split("\n")
			.slice(3)
			.join("\n")
			.split("\n<details><summary>Prompt To Fix With AI</summary>")[0]
			.trim();
		return [
			{
				threadId: thread.id,
				resolved: thread.isResolved,
				outdated: thread.isOutdated,
				severity: meta.severity,
				security: meta.security ?? false,
				title: meta.title,
				path: thread.path,
				line: thread.line ?? thread.originalLine,
				startLine: thread.startLine ?? thread.originalStartLine ?? null,
				body,
				url: first.url,
				replies: replies.map((r) => ({
					author: r.author?.login,
					body: r.body,
				})),
			},
		];
	});
}

function summaryComment({ repo, number }) {
	const me = viewer();
	const mine = apiAll(
		`repos/${repo}/issues/${number}/comments?per_page=100`,
	).filter(
		(c) => c.body?.startsWith(SUMMARY_MARKER) && (!me || c.user.login === me),
	);
	const comment = mine.at(-1);
	if (!comment) return null;
	const state = STATE_RE.exec(comment.body);
	return {
		id: comment.id,
		url: comment.html_url,
		...(state ? JSON.parse(state[1]) : {}),
	};
}

const DEFAULT_CHECK = "Paradev Review";

const claimFile = ({ repo, sha, name }) =>
	join(
		tmpdir(),
		`pr-review-claim-${`${repo}-${name}`.replace(/[^\w.-]+/g, "_")}-${sha}.json`,
	);

/**
 * The check run this run created in `context`, if it did. `post` and `fail`
 * only ever change that one: another run's check on the same commit, live or
 * finished, is not theirs to touch.
 */
function ownClaim(target) {
	try {
		return JSON.parse(readFileSync(claimFile(target), "utf8")).id ?? null;
	} catch {
		return null;
	}
}

function checkRuns({ repo, sha, name }) {
	try {
		return api(
			`repos/${repo}/commits/${sha}/check-runs?check_name=${encodeURIComponent(name)}&filter=all`,
		).check_runs;
	} catch {
		return [];
	}
}

function claimIsLive({ repo, id }) {
	try {
		return api(`repos/${repo}/check-runs/${id}`).status !== "completed";
	} catch {
		return false;
	}
}

/**
 * Updates this run's own check run, or creates one when it has none. Never
 * throws: a token that cannot write checks (a personal access token, say)
 * still gets its comments posted, and the caller reports why the check is
 * missing.
 */
function setCheck({
	repo,
	sha,
	name,
	id,
	status,
	conclusion,
	title,
	summary,
	detailsUrl,
}) {
	const body = {
		name,
		head_sha: sha,
		status,
		...(conclusion ? { conclusion } : {}),
		...(detailsUrl ? { details_url: detailsUrl } : {}),
		output: { title, summary: (summary ?? title).slice(0, 65000) },
	};
	try {
		const run = id
			? send("PATCH", `repos/${repo}/check-runs/${id}`, body)
			: send("POST", `repos/${repo}/check-runs`, body);
		return { name, url: run.html_url, conclusion: conclusion ?? null, title };
	} catch (error) {
		const reason = `${error.stderr ?? error.message}`.trim().split("\n")[0];
		return { name, url: null, conclusion: null, title, error: reason };
	}
}

const STALE_CLAIM_MS = 20 * 60 * 1000;
const IN_PROGRESS_NOTE =
	"A review of this commit is running. If this still says in progress after 20 minutes, the run stopped before it could post: push a commit, or ask an agent to review the pull request again, and the check is replaced.";

/**
 * Starts the in-progress check run, which doubles as the lock on the commit:
 * two pushes close together start two runs, and by the time either asks, the
 * pull request's head is the same commit for both. The run that finds another
 * one already in progress stands down. When both create one before either
 * looks, the older check run wins and the newer cancels its own.
 */
function claimCheck({ repo, sha, name, force }) {
	const inProgress = () =>
		api(
			`repos/${repo}/commits/${sha}/check-runs?check_name=${encodeURIComponent(name)}&filter=all`,
		).check_runs.filter((run) => run.status !== "completed");
	const cancel = (run, title) =>
		send("PATCH", `repos/${repo}/check-runs/${run.id}`, {
			status: "completed",
			conclusion: "cancelled",
			output: { title, summary: title },
		});
	try {
		for (const run of inProgress()) {
			const stale = Date.now() - Date.parse(run.started_at) > STALE_CLAIM_MS;
			if (!stale && !force) {
				return { claimed: false, check: { name, url: run.html_url } };
			}
			cancel(run, stale ? "Review did not finish" : "Restarted");
		}
		const mine = send("POST", `repos/${repo}/check-runs`, {
			name,
			head_sha: sha,
			status: "in_progress",
			output: { title: "Review in progress", summary: IN_PROGRESS_NOTE },
		});
		const oldest = inProgress().sort((a, b) => a.id - b.id)[0];
		if (oldest && oldest.id !== mine.id) {
			cancel(mine, "Another review of this commit is in progress");
			return { claimed: false, check: { name, url: oldest.html_url } };
		}
		writeFileSync(
			claimFile({ repo, sha, name }),
			JSON.stringify({ id: mine.id }),
		);
		return { claimed: true, check: { name, url: mine.html_url } };
	} catch (error) {
		// No check, no lock: `post` still refuses to post a commit twice.
		const reason = `${error.stderr ?? error.message}`.trim().split("\n")[0];
		return { claimed: true, check: { name, url: null, error: reason } };
	}
}

// ----------------------------------------------------------------- commands

function context(flags) {
	const target = parsePr(flags.pr, flags.repo);
	const pr = api(`repos/${target.repo}/pulls/${target.number}`);
	const headSha = flags.head ?? pr.head.sha;
	const pinned = Boolean(flags.head);
	const summary = summaryComment(target);
	const threads = findingThreads(target);
	const compare = api(
		`repos/${target.repo}/compare/${pr.base.sha}...${headSha}`,
	);

	let skip = null;
	if (!pinned) {
		if (pr.state !== "open") skip = "closed";
		else if (pr.draft && !flags["include-drafts"]) skip = "draft";
		else if (pr.user.type === "Bot" && !flags["include-bots"])
			skip = "bot_author";
		else if (summary?.sha === headSha && !flags.force)
			skip = "already_reviewed";
	}
	let check = null;
	if (!skip && !pinned && !flags["no-check"]) {
		const claim = claimCheck({
			repo: target.repo,
			sha: headSha,
			name: flags["check-name"] ?? DEFAULT_CHECK,
			force: Boolean(flags.force),
		});
		check = claim.check;
		if (!claim.claimed) skip = "review_in_progress";
	}
	if (skip === "bot_author" && !flags["no-check"]) {
		// A required check that never appears blocks the pull request for ever.
		const name = flags["check-name"] ?? DEFAULT_CHECK;
		const existing = checkRuns({ repo: target.repo, sha: headSha, name })[0];
		check = existing
			? { name, url: existing.html_url }
			: setCheck({
					repo: target.repo,
					sha: headSha,
					name,
					status: "completed",
					conclusion: "skipped",
					title: "Not reviewed: opened by a bot",
				});
	}

	const result = {
		repo: target.repo,
		number: target.number,
		url: pr.html_url,
		title: pr.title,
		body: authorBody(pr.body),
		author: pr.user.login,
		baseRef: pr.base.ref,
		baseSha: pr.base.sha,
		mergeBaseSha: compare.merge_base_commit.sha,
		headRef: pr.head.ref,
		headSha,
		skip,
		check,
		previous: {
			reviews: summary?.reviews ?? 0,
			lastReviewedSha: summary?.sha ?? null,
			lastScore: summary?.score ?? null,
			openFindings: threads.filter((t) => !t.resolved),
		},
		files: (compare.files ?? []).map((f) => ({
			path: f.filename,
			status: f.status,
			additions: f.additions,
			deletions: f.deletions,
		})),
		git: [
			`git fetch --no-tags origin ${headSha} ${compare.merge_base_commit.sha}`,
			`git worktree add --detach "\${TMPDIR:-/tmp}/pr-review-${headSha.slice(0, 12)}" ${headSha}`,
			`git diff ${compare.merge_base_commit.sha}...${headSha}`,
		],
		cleanup: `git worktree remove --force "\${TMPDIR:-/tmp}/pr-review-${headSha.slice(0, 12)}"`,
	};
	process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
	return skip ? EXIT.skipped : EXIT.ok;
}

function post(flags) {
	const target = parsePr(flags.pr, flags.repo);
	const sha = flags.sha;
	if (!sha) throw new Error("--sha is required: the commit that was reviewed");
	const review = JSON.parse(readFileSync(flags.review, "utf8"));
	const problems = validateReview(review);
	if (problems.length)
		throw new Error(`Invalid review file:\n- ${problems.join("\n- ")}`);
	const dryRun = Boolean(flags["dry-run"]);
	const checkName = flags["check-name"] ?? DEFAULT_CHECK;
	const passScore = Number(flags["pass-score"] ?? 5);

	const claimId = flags["no-check"]
		? null
		: ownClaim({ repo: target.repo, sha, name: checkName });

	const pr = api(`repos/${target.repo}/pulls/${target.number}`);
	if (!dryRun && pr.head.sha !== sha) {
		if (claimId) {
			setCheck({
				repo: target.repo,
				sha,
				name: checkName,
				id: claimId,
				status: "completed",
				conclusion: "cancelled",
				title: "Superseded by a newer commit",
			});
		}
		process.stderr.write(
			`Superseded: reviewed ${sha} but the pull request is now at ${pr.head.sha}. Nothing posted.\n`,
		);
		return EXIT.superseded;
	}

	const previous = summaryComment(target);
	// A commit is posted once. The exception is a re-review someone asked for:
	// `context --force` gave this run the claim, and holding it allows this.
	const rereview =
		flags.force ||
		(claimId !== null && claimIsLive({ repo: target.repo, id: claimId }));
	if (!dryRun && previous?.sha === sha && !rereview) {
		process.stderr.write(
			`Superseded: another run already posted the review of ${sha}. Nothing posted.\n`,
		);
		return EXIT.superseded;
	}

	const open = findingThreads(target).filter((t) => !t.resolved);
	const stray = unaccountedThreads(open, review);
	if (stray.length) {
		throw new Error(
			`These findings from an earlier review are still open. Carry each one (give a finding its threadId) or list it in "resolved":\n${stray
				.map((t) => `- ${t.threadId} ${t.path}:${t.line} ${t.title}`)
				.join("\n")}`,
		);
	}
	const openById = new Map(open.map((t) => [t.threadId, t]));

	const compare = api(`repos/${target.repo}/compare/${pr.base.sha}...${sha}`);
	const filesByPath = new Map(
		(compare.files ?? []).map((f) => [f.filename, f]),
	);
	const findings = review.findings.map((finding) => ({ ...finding }));
	const comments = [];
	const fresh = [];
	// Findings GitHub cannot attach where the review asked: off the diff
	// entirely, or moved to the file or to a single line.
	const unanchored = [];
	const moved = [];
	for (const finding of findings) {
		const carried = finding.threadId && openById.get(finding.threadId);
		if (carried) {
			finding.url = carried.url;
			continue;
		}
		const anchor = anchorFor(finding, filesByPath);
		if (anchor.kind === "none") {
			unanchored.push(finding.title);
			continue;
		}
		if (anchor.kind === "file") moved.push(finding.title);
		const comment = { path: finding.path, body: renderInlineComment(finding) };
		if (anchor.kind === "file") comment.subject_type = "file";
		else {
			comment.line = anchor.end;
			comment.side = "RIGHT";
			if (anchor.kind === "lines") {
				comment.start_line = anchor.start;
				comment.start_side = "RIGHT";
			}
		}
		comments.push(comment);
		fresh.push(finding);
	}

	const score = scoreFor(findings);
	const reviews = (previous?.reviews ?? 0) + 1;
	const commit = api(`repos/${target.repo}/commits/${sha}`);
	const render = () =>
		renderSummary({
			review,
			findings,
			score,
			reviews,
			repo: target.repo,
			sha,
			commitTitle: commit.commit.message.split("\n")[0],
		});
	const verdict = checkFor({
		score,
		findings,
		passScore,
		allowP2: Boolean(flags["allow-p2"]),
	});

	if (dryRun) {
		const out = flags.out ?? "review-out";
		mkdirSync(out, { recursive: true });
		writeFileSync(join(out, "summary.md"), `${render()}\n`);
		writeFileSync(
			join(out, "comments.json"),
			`${JSON.stringify(comments, null, 2)}\n`,
		);
		writeFileSync(
			join(out, "result.json"),
			`${JSON.stringify({ score, check: verdict, reviews, resolved: review.resolved ?? [] }, null, 2)}\n`,
		);
		process.stdout.write(
			`${JSON.stringify({ dryRun: true, out, score, check: verdict, unanchored, movedToFile: moved }, null, 2)}\n`,
		);
		return EXIT.ok;
	}

	// A review takes only comments on lines. A finding moved to its file goes
	// through the single-comment endpoint, which is the one that accepts it.
	const onLines = [];
	const onFiles = [];
	comments.forEach((comment, index) => {
		const entry = { comment, finding: fresh[index] };
		(comment.subject_type === "file" ? onFiles : onLines).push(entry);
	});
	if (onLines.length > 0) {
		const created = send(
			"POST",
			`repos/${target.repo}/pulls/${target.number}/reviews`,
			{
				commit_id: sha,
				event: "COMMENT",
				body: "",
				comments: onLines.map((entry) => entry.comment),
			},
		);
		const posted = apiAll(
			`repos/${target.repo}/pulls/${target.number}/reviews/${created.id}/comments?per_page=100`,
		);
		// GitHub returns a review's comments in the order they were sent.
		onLines.forEach((entry, index) => {
			entry.finding.url = posted[index]?.html_url;
		});
	}
	for (const { comment, finding } of onFiles) {
		try {
			finding.url = send(
				"POST",
				`repos/${target.repo}/pulls/${target.number}/comments`,
				{ commit_id: sha, ...comment },
			).html_url;
		} catch {
			// Not a file GitHub will take a comment on: the summary still lists it.
			moved.splice(moved.indexOf(finding.title), 1);
			unanchored.push(finding.title);
		}
	}

	for (const threadId of review.resolved ?? []) {
		if (!openById.has(threadId)) continue;
		graphql(
			"mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{id}}}",
			{ id: threadId },
		);
	}

	const body = render();
	const summary = previous
		? send("PATCH", `repos/${target.repo}/issues/comments/${previous.id}`, {
				body,
			})
		: send("POST", `repos/${target.repo}/issues/${target.number}/comments`, {
				body,
			});

	const check = flags["no-check"]
		? null
		: setCheck({
				repo: target.repo,
				sha,
				name: checkName,
				id: claimId,
				status: "completed",
				...verdict,
				summary: body,
				detailsUrl: summary.html_url,
			});
	process.stdout.write(
		`${JSON.stringify(
			{
				score,
				check,
				summaryUrl: summary.html_url,
				posted: fresh.length,
				carried: findings.length - fresh.length,
				resolved: (review.resolved ?? []).filter((id) => openById.has(id))
					.length,
				unanchored,
				movedToFile: moved,
			},
			null,
			2,
		)}\n`,
	);
	return EXIT.ok;
}

function fail(flags) {
	const target = parsePr(flags.pr, flags.repo);
	if (!flags.sha) throw new Error("--sha is required");
	const name = flags["check-name"] ?? DEFAULT_CHECK;
	const id = ownClaim({ repo: target.repo, sha: flags.sha, name });
	// Only this run's unfinished check. A skip or a superseded run holds none,
	// and must not cancel the review another run posted or is still writing.
	if (id === null || !claimIsLive({ repo: target.repo, id })) {
		process.stdout.write(
			`${JSON.stringify({ check: null, note: "This run holds no unfinished check on that commit. Nothing changed." }, null, 2)}\n`,
		);
		return EXIT.ok;
	}
	const check = setCheck({
		repo: target.repo,
		sha: flags.sha,
		name,
		id,
		status: "completed",
		conclusion: "cancelled",
		title: flags.reason ?? "Review did not finish",
	});
	process.stdout.write(`${JSON.stringify({ check }, null, 2)}\n`);
	return EXIT.ok;
}

export function parseFlags(argv) {
	const flags = {};
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (!arg.startsWith("--")) throw new Error(`Unexpected argument: ${arg}`);
		const next = argv[i + 1];
		if (next === undefined || next.startsWith("--")) flags[arg.slice(2)] = true;
		else {
			flags[arg.slice(2)] = next;
			i += 1;
		}
	}
	return flags;
}

function main() {
	const [command, ...rest] = process.argv.slice(2);
	const commands = { context, post, fail };
	if (!commands[command]) {
		process.stderr.write(
			"Usage: review.mjs context|post|fail --pr <url|number> [options]\n",
		);
		return EXIT.usage;
	}
	try {
		return commands[command](parseFlags(rest));
	} catch (error) {
		const detail = error.stderr ? `\n${error.stderr}` : "";
		process.stderr.write(`${error.message}${detail}\n`);
		return 1;
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	process.exitCode = main();
}
