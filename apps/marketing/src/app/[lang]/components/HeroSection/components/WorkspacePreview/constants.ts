import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { AgentId } from "@/app/[lang]/components/AgentLogo";

export interface Workspace {
	agent: AgentId;
	name: string;
	status: "working" | "attention";
	title: MessageDescriptor;
	branch: string;
	prompt: MessageDescriptor;
	reply: MessageDescriptor;
	command: string;
	path: string;
	diff: readonly (readonly [
		line: number,
		sign: "+" | "-" | " ",
		code: string,
	])[];
}

export const WORKSPACES = [
	{
		agent: "claude",
		name: "Claude Code",
		status: "working",
		title: msg({ message: "Fix flaky auth tests" }),
		branch: "fix/login",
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
	{
		agent: "codex",
		name: "Codex",
		status: "working",
		title: msg({ message: "Remember dark mode" }),
		branch: "feat/theme",
		prompt: msg({ message: "Keep my theme when I reload the page." }),
		reply: msg({
			message:
				"I saved the theme in local storage. I'm testing both light and dark mode.",
		}),
		command: "bun test theme",
		path: "src/useTheme.ts",
		diff: [
			[8, " ", "const [theme, setTheme] = useState("],
			[9, "-", '  "light",'],
			[9, "+", '  () => localStorage.getItem("theme")'],
			[10, "+", '    ?? "light",'],
			[11, " ", ");"],
			[12, " ", ""],
			[13, "+", "useEffect(() => {"],
			[14, "+", '  localStorage.setItem("theme", theme);'],
			[15, "+", "}, [theme]);"],
		],
	},
	{
		agent: "gemini",
		name: "Gemini",
		status: "attention",
		title: msg({ message: "Paginate invoices" }),
		branch: "feat/invoices",
		prompt: msg({ message: "Split the invoice list into pages." }),
		reply: msg({
			message: "I set the page size to 25. Should users be able to change it?",
		}),
		command: "bun test invoices",
		path: "src/invoices.ts",
		diff: [
			[23, " ", "export function getInvoices("],
			[24, " ", "  accountId: string,"],
			[25, "+", "  page = 1,"],
			[26, " ", ") {"],
			[27, " ", "  return db.invoice.findMany({"],
			[28, " ", "    where: { accountId },"],
			[29, "+", '    orderBy: { id: "desc" },'],
			[30, "+", "    skip: (page - 1) * 25,"],
			[31, "+", "    take: 25,"],
			[32, " ", "  });"],
			[33, " ", "}"],
		],
	},
] as const satisfies readonly Workspace[];
