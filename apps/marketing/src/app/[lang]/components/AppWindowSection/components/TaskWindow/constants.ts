import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { AgentId } from "@/app/[lang]/components/AgentLogo";
import type { WorkspaceState } from "@/lib/workspace-states";

export type DiffLine = readonly [
	line: number,
	sign: "+" | "-" | " ",
	code: string,
];

export interface Task {
	name: string;
	agent: AgentId;
	agentName: string;
	state: WorkspaceState;
	branch: string;
	prompt: MessageDescriptor;
	reply?: MessageDescriptor;
	command: string;
	approval?: string;
	path: string;
	diff: readonly DiffLine[];
}

export const TASKS: readonly Task[] = [
	{
		name: "Settings → modal",
		agent: "claude",
		agentName: "Claude Code",
		state: "attention",
		branch: "settings-modal",
		prompt: msg({
			message:
				"Move Settings into a modal so people don't leave their workspace. Keep the search filtering, and make ⌘, open it from anywhere.",
		}),
		command: "bun test settings",
		approval: "git push -u origin settings-modal",
		path: "src/hotkeys/useHotkeys.ts",
		diff: [
			[13, " ", 'import { hotkeys } from "./registry";'],
			[14, "+", 'import { openSettings } from "@/settings";'],
			[15, " ", ""],
			[16, " ", "export function useHotkeys(scope: Scope) {"],
			[17, " ", "  useEffect(function bind() {"],
			[18, "+", "    // ⌘, opens Settings from anywhere"],
			[19, "+", '    hotkeys.bind("mod+comma", openSettings,'],
			[20, "+", "      { global: true });"],
			[21, " ", "    return hotkeys.attach(scope);"],
			[22, " ", "  }, [scope]);"],
			[23, " ", "}"],
		],
	},
	{
		name: "Command palette v2",
		agent: "codex",
		agentName: "Codex",
		state: "review",
		branch: "command-palette-v2",
		prompt: msg({
			message: "Show my recent workspaces first in the command palette.",
		}),
		reply: msg({
			message:
				"Recent workspaces now come first. The pull request is open and its checks are running.",
		}),
		command: "bun test palette",
		path: "src/palette/usePalette.ts",
		diff: [
			[31, " ", "export function usePalette(query: string) {"],
			[32, " ", "  const workspaces = useWorkspaces();"],
			[33, "+", "  const recent = useRecentWorkspaces(5);"],
			[34, " ", "  return useMemo(() => {"],
			[35, "-", "    return rank(workspaces, query);"],
			[35, "+", "    const rest = without(workspaces, recent);"],
			[36, "+", "    return query"],
			[37, "+", "      ? rank(workspaces, query)"],
			[38, "+", "      : [...recent, ...rest];"],
			[39, " ", "  }, [workspaces, recent, query]);"],
			[40, " ", "}"],
		],
	},
	{
		name: "Fix flaky auth tests",
		agent: "opencode",
		agentName: "OpenCode",
		state: "working",
		branch: "flaky-auth-tests",
		prompt: msg({
			message: "Fix the login test. It keeps failing on slow CI runs.",
		}),
		reply: msg({
			message:
				"I replaced the fixed delay with a check for the dashboard. I'm rerunning the test.",
		}),
		command: "bunx playwright test login",
		path: "tests/login.spec.ts",
		diff: [
			[11, " ", ""],
			[12, " ", 'test("login", async ({ page }) => {'],
			[13, " ", "  await signIn(page);"],
			[14, "-", "  await page.waitForTimeout(500);"],
			[14, "+", "  await expect("],
			[15, "+", '    page.getByRole("heading", {'],
			[16, "+", '      name: "Dashboard",'],
			[17, "+", "    }),"],
			[18, "+", "  ).toBeVisible();"],
			[19, " ", "});"],
		],
	},
];
