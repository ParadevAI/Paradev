import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CANONICAL_URLS } from "@superset/shared/constants";
import { renderBoard } from "./render-board";

export const WORKSPACE_BOARD_URI = "ui://paradev/workspace-board/v1";
export const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";
const MCP_APPS_PROTOCOL_VERSION = "2026-01-26";
const RESULT_WAIT_MS = 10_000;

const STYLE = `
:root{color-scheme:light dark;--fg:var(--color-text-primary,light-dark(#141413,#faf9f5));--fg3:var(--color-text-tertiary,light-dark(#73726c,#9c9a92));--hover:color-mix(in oklab,var(--fg) 6%,transparent);--line:var(--color-border-tertiary,light-dark(rgba(31,30,29,.15),rgba(222,220,209,.15)));--danger:var(--color-text-danger,light-dark(#7f2c28,#ee8884));font-family:var(--font-sans,system-ui,sans-serif)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}html,body{margin:0;background:transparent}
body{padding:10px 8px 8px;color:var(--fg);font-size:13px;line-height:1.3;container-type:inline-size}
header{display:flex;align-items:baseline;justify-content:space-between;padding:2px 8px 6px}
h1{margin:0;font-size:var(--font-heading-sm-size,14px);font-weight:var(--font-weight-semibold,600)}
.count,.trail,.branch,.more{font-size:11px;color:var(--fg3)}
.group+.group{margin-top:6px}
h2,.row{display:flex;align-items:center;gap:8px;height:28px;padding:0 8px;border-radius:var(--border-radius-sm,6px);margin:0}
h2{font-size:13px;font-weight:var(--font-weight-medium,500)}
.tile{display:flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none;border-radius:4px;border:var(--border-width-regular,.5px) solid var(--line);background:var(--hover);color:var(--fg3);font-size:9px}
.project{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.count{font-weight:var(--font-weight-normal,400)}
ul{list-style:none;margin:0;padding:0}
.row{padding-left:24px}.row:hover{background:var(--hover)}.row[hidden]{display:none}
.lead{display:flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none}
.dot{width:6px;height:6px;border-radius:50%;background:color-mix(in oklab,var(--fg3) 50%,transparent)}
.dot[data-tone=success]{background:var(--color-border-success,light-dark(#437426,#599130))}.dot[data-tone=danger]{background:var(--color-border-danger,light-dark(#a73d39,#cd5c58))}
.wave{display:grid;grid-template-columns:repeat(3,3px);gap:1px;color:var(--fg3)}
.wave i{width:3px;height:3px;border-radius:.5px;background:currentColor;animation:wave 1.2s steps(3,end) infinite both}
.wave i:nth-child(2),.wave i:nth-child(4){animation-delay:.1s}.wave i:nth-child(3),.wave i:nth-child(5),.wave i:nth-child(7){animation-delay:.2s}.wave i:nth-child(6),.wave i:nth-child(8){animation-delay:.3s}.wave i:nth-child(9){animation-delay:.4s}
@keyframes wave{0%,58.333%,100%{opacity:0}12.5%,45.833%{opacity:1}}
@media (prefers-reduced-motion:reduce){.wave i{animation:none}}
.name{flex:0 1 auto;min-width:3ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:color-mix(in oklab,var(--fg) 85%,transparent)}
.row:hover .name{color:var(--fg)}
.branch{flex:0 10 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--font-mono,ui-monospace,monospace)}
.trail{display:flex;align-items:center;gap:6px;margin-left:auto;padding-left:8px;white-space:nowrap;font-variant-numeric:tabular-nums}
.trail [data-tone=danger]{color:var(--danger)}
.cloud{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linejoin:round;opacity:.7}
.more{appearance:none;display:block;width:100%;height:28px;padding:0 8px 0 48px;border:0;border-radius:var(--border-radius-sm,6px);background:none;font-family:inherit;text-align:left;cursor:pointer}
.more:hover{background:var(--hover);color:var(--fg)}.more:focus-visible{outline:2px solid var(--color-ring-primary,currentColor);outline-offset:-2px}
@media (pointer:coarse){h2,.row,.more{height:44px}}
@container (max-width:420px){.branch{display:none}}
.empty{color:var(--fg3);margin:0;padding:4px 8px}.error{color:var(--danger);margin:0;padding:4px 8px;white-space:pre-wrap}`;

const BRIDGE = `
const board = document.getElementById("board");
const show = (toolResult) => {
	clearTimeout(resultWait);
	board.innerHTML = renderBoard(toolResult);
};
const resultWait = setTimeout(() => show(null), ${RESULT_WAIT_MS});
let nextId = 1;
const post = (message) => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
const applyContext = (context) => {
	if (!context) return;
	if (context.theme) document.documentElement.dataset.theme = context.theme;
	const variables = context.styles && context.styles.variables;
	if (variables) for (const [name, value] of Object.entries(variables)) {
		if (value) document.documentElement.style.setProperty(name, value);
	}
};
const reportSize = () => post({ method: "ui/notifications/size-changed", params: { height: Math.ceil(document.documentElement.getBoundingClientRect().height) } });
const resizeObserver = new ResizeObserver(reportSize);
resizeObserver.observe(document.body);
board.addEventListener("click", (event) => {
	const more = event.target.closest("[data-more]");
	if (!more) return;
	for (const row of more.parentElement.querySelectorAll(".row[hidden]")) row.hidden = false;
	more.remove();
});
const initializeId = nextId++;
window.addEventListener("message", (event) => {
	if (event.source !== window.parent) return;
	const message = event.data;
	if (!message || message.jsonrpc !== "2.0") return;
	if (message.id === initializeId && message.result) {
		applyContext(message.result.hostContext);
		post({ method: "ui/notifications/initialized" });
	} else if (message.method === "ui/notifications/tool-result") {
		show(message.params);
	} else if (message.method === "ui/notifications/tool-cancelled") {
		show({ isError: true, content: [{ text: message.params && message.params.reason }] });
	} else if (message.method === "ui/notifications/host-context-changed") {
		applyContext(message.params);
	} else if (message.method === "ui/resource-teardown") {
		clearTimeout(resultWait);
		resizeObserver.disconnect();
		post({ id: message.id, result: {} });
	}
});
post({ id: initializeId, method: "ui/initialize", params: { appInfo: { name: "paradev-workspace-board", version: "1" }, appCapabilities: { availableDisplayModes: ["inline"] }, protocolVersion: "${MCP_APPS_PROTOCOL_VERSION}" } });`;

export const WORKSPACE_BOARD_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<style>${STYLE}</style>
</head>
<body>
<main id="board"><p class="empty">Loading workspaces…</p></main>
<script>
const renderBoard = ${renderBoard.toString()};
${BRIDGE}
</script>
</body>
</html>`;

export function registerWorkspaceBoard(server: McpServer): void {
	server.registerResource(
		"workspace-board",
		WORKSPACE_BOARD_URI,
		{
			title: "Workspace board",
			description:
				"Read-only board of the workspaces returned by workspaces_list, grouped by host and project.",
			mimeType: MCP_APP_MIME_TYPE,
		},
		async () => ({
			contents: [
				{
					uri: WORKSPACE_BOARD_URI,
					mimeType: MCP_APP_MIME_TYPE,
					text: WORKSPACE_BOARD_HTML,
					_meta: {
						ui: {
							prefersBorder: true,
							csp: { connectDomains: [], resourceDomains: [] },
						},
						"openai/widgetDomain": CANONICAL_URLS.MARKETING,
					},
				},
			],
		}),
	);
}
