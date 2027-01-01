/**
 * Serialized with `toString()` into the board's HTML, so it must stay
 * self-contained: no imports and no references to other module-level names.
 */
export function renderBoard(toolResult: unknown, now = Date.now()): string {
	type Row = Record<string, unknown>;
	const VISIBLE_ROWS_PER_GROUP = 3;
	const CLOUD_GLYPH =
		'<svg class="cloud" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 12.5a3 3 0 0 1-.4-5.97 4 4 0 0 1 7.8.97 2.5 2.5 0 0 1-.4 5z"/></svg>';
	const escapeHtml = (value: unknown) =>
		String(value).replace(
			/[&<>"']/g,
			(char) =>
				({
					"&": "&amp;",
					"<": "&lt;",
					">": "&gt;",
					'"': "&quot;",
					"'": "&#39;",
				})[char] as string,
		);
	const text = (value: unknown) =>
		typeof value === "string" && value.length > 0 ? value : null;
	const statusOf = (row: Row) => {
		if (text(row.status)) return text(row.status) as string;
		if (row.archivedAt) return "archived";
		if (row.worktreeExists === false) return "missing";
		return null;
	};
	const toneOf = (status: string | null) => {
		if (status === "awake") return "success";
		if (status === "failed" || status === "missing") return "danger";
		return "neutral";
	};
	const timeOf = (row: Row) => {
		const times = text(row.status)
			? [row.agentStatusAt, row.createdAt]
			: [row.lastActivityAt, row.updatedAt, row.createdAt];
		for (const value of times) {
			if (typeof value !== "string" && typeof value !== "number") continue;
			const time = new Date(value).getTime();
			if (time > 0) return time;
		}
		return 0;
	};
	const relativeTime = (time: number) => {
		if (!time) return null;
		const format = new Intl.RelativeTimeFormat(undefined, {
			numeric: "auto",
			style: "narrow",
		});
		const minutes = Math.round((time - now) / 60000);
		if (Math.abs(minutes) < 60) return format.format(minutes, "minute");
		const hours = Math.round(minutes / 60);
		if (Math.abs(hours) < 24) return format.format(hours, "hour");
		return format.format(Math.round(hours / 24), "day");
	};
	const leadOf = (status: string | null) => {
		if (status === "provisioning") {
			return `<span class="wave" aria-hidden="true">${"<i></i>".repeat(9)}</span>`;
		}
		const label =
			status === "awake"
				? ' role="img" aria-label="awake"'
				: ' aria-hidden="true"';
		return `<span class="dot" data-tone="${toneOf(status)}"${label}></span>`;
	};

	const result =
		toolResult && typeof toolResult === "object" ? (toolResult as Row) : {};
	if (result.isError) {
		const message = (Array.isArray(result.content) ? result.content : [])
			.map((part) =>
				part && typeof part === "object" ? text(part.text) : null,
			)
			.filter((part) => part !== null)
			.join("\n");
		return `<p class="error">${escapeHtml(message || "Could not list workspaces")}</p>`;
	}

	const content =
		result.structuredContent && typeof result.structuredContent === "object"
			? (result.structuredContent as Row)
			: {};
	if (!Array.isArray(content.result)) {
		return '<p class="empty">The workspace list has not reached this card. It may be too long for this app. Ask for fewer workspaces, or search by name.</p>';
	}
	const rows = content.result.filter(
		(row): row is Row => !!row && typeof row === "object",
	);
	if (rows.length === 0) {
		return '<p class="empty">No workspaces</p>';
	}

	const byProject = new Map<string, Row[]>();
	for (const row of rows) {
		const project =
			text(row.projectName) ?? (text(row.status) ? "Cloud" : "Workspaces");
		byProject.set(project, [...(byProject.get(project) ?? []), row]);
	}
	const groups = [...byProject.entries()]
		.map(
			([project, projectRows]) =>
				[
					project,
					[...projectRows].sort((a, b) => timeOf(b) - timeOf(a)),
				] as const,
		)
		.sort(([, a], [, b]) => timeOf(b[0] as Row) - timeOf(a[0] as Row));

	const sections = groups
		.map(([project, projectRows]) => {
			const items = projectRows
				.map((row, index) => {
					const name =
						text(row.name) ?? text(row.branch) ?? text(row.id) ?? "Workspace";
					const branch = text(row.branch);
					const status = statusOf(row);
					const trailing =
						status && status !== "awake" ? status : relativeTime(timeOf(row));
					return [
						`<li class="row"${index >= VISIBLE_ROWS_PER_GROUP ? " hidden" : ""}>`,
						`<span class="lead">${leadOf(status)}</span>`,
						`<span class="name">${escapeHtml(name)}</span>`,
						branch && branch !== name
							? `<span class="branch">${escapeHtml(branch)}</span>`
							: "",
						'<span class="trail">',
						trailing
							? `<span data-tone="${toneOf(status)}">${escapeHtml(trailing)}</span>`
							: "",
						text(row.status) ? CLOUD_GLYPH : "",
						"</span>",
						"</li>",
					].join("");
				})
				.join("");
			const hidden = projectRows.length - VISIBLE_ROWS_PER_GROUP;
			return [
				'<section class="group">',
				"<h2>",
				`<span class="tile" aria-hidden="true">${escapeHtml(([...project][0] ?? "").toUpperCase())}</span>`,
				`<span class="project">${escapeHtml(project)}</span>`,
				`<span class="count">${projectRows.length}</span>`,
				"</h2>",
				`<ul>${items}</ul>`,
				hidden > 0
					? `<button type="button" class="more" data-more>Show ${hidden} more</button>`
					: "",
				"</section>",
			].join("");
		})
		.join("");

	const count =
		Number(content.total) > rows.length
			? `${rows.length} of ${Number(content.total)}`
			: String(rows.length);
	const summary =
		groups.length > 1 ? `${count} in ${groups.length} projects` : count;
	return `<header><h1>Workspaces</h1><span class="count">${summary}</span></header>${sections}`;
}
