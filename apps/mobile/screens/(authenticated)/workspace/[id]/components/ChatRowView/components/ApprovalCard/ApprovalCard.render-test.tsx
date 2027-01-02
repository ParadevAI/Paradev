import { afterAll, afterEach, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const APPROVAL_CARD =
	"@/screens/(authenticated)/workspace/[id]/components/ChatRowView/components/ApprovalCard";
mockNative({
	[`${APPROVAL_CARD}/components/QuestionForm`]: { QuestionForm: () => null },
	"@/components/ui/badge": {
		Badge: ({ children }: { children: React.ReactNode }) => children,
	},
	"@/components/ui/icon": { Icon: () => null },
	"@/lib/open-url": { openUrl: async () => true },
	"expo-clipboard": { setStringAsync: async () => true },
});
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { MIGRATION_APPROVAL, toolCall } = await import("../../fixtures");
const { ApprovalCard } = await import("./ApprovalCard");

afterEach(cleanup);

const COMMAND = "rm -rf $dir/cache && bun install";
const WARNING =
	"Dangerous rm operation on possibly-empty variable path: $dir/cache in `rm -rf $dir/cache`";
const shell = toolCall("tool-migrate", {
	title: COMMAND,
	toolKind: "execute",
	status: "running",
	rawInput: { command: COMMAND },
});
const ask = { ...MIGRATION_APPROVAL, detail: undefined };
const text = () => document.body.textContent ?? "";

test("a command card starts with the command, not with a question above it", () => {
	render(<ApprovalCard approval={ask} target={shell} />);
	expect(text()).toStartWith(COMMAND);
	expect(text()).not.toContain("Run this command?");
});

test("a long command shows its two ends until Full command opens it", () => {
	const long = ["git fetch", ...Array(12).fill("bun test"), "git push"].join(
		" && ",
	);
	const card = render(
		<ApprovalCard
			approval={{ ...ask, title: long }}
			target={{ ...shell, title: long, rawInput: { command: long } }}
		/>,
	);
	expect(text()).toStartWith("git fetch && bun test");
	expect(text()).toContain("bun test && git push");
	expect(text()).not.toContain(long);
	fireEvent.click(card.getByText("Full command"));
	expect(text()).toContain(long);
});

test("a short command has nothing more to open", () => {
	const card = render(<ApprovalCard approval={ask} target={shell} />);
	expect(card.queryByText("Full command")).toBeNull();
});

test("the changes of an edit are closed until they are opened", () => {
	const edit = toolCall("tool-edit", {
		title: "Edit timeouts.ts",
		toolKind: "edit",
		status: "running",
		content: [
			{ type: "diff", path: "timeouts.ts", oldText: "5\n", newText: "30\n" },
		],
	});
	const card = render(
		<ApprovalCard approval={{ ...ask, title: edit.title }} target={edit} />,
	);
	expect(text()).not.toContain("+30");
	fireEvent.click(card.getByText("Changes"));
	expect(text()).toContain("+30");
	fireEvent.click(card.getByText("Changes"));
	expect(text()).not.toContain("+30");
});

test("the agent's own deletion warning waits behind Full command", () => {
	const card = render(
		<ApprovalCard approval={{ ...ask, reason: WARNING }} target={shell} />,
	);
	expect(text()).toContain("An empty path variable");
	expect(text()).not.toContain(WARNING);
	fireEvent.click(card.getByText("Full command"));
	expect(text()).toContain(WARNING);
});

test("a link card shows no reason", () => {
	const link = { url: "https://example.com/connect" };
	render(<ApprovalCard approval={{ ...ask, link, reason: "Needs access" }} />);
	expect(text()).toContain("Open this link?");
	expect(text()).not.toContain("Needs access");
});

test("an answer right under its tool call does not repeat the title", () => {
	const answered = {
		...ask,
		status: "answered",
		decision: { type: "accept" },
	} as const;
	const card = render(<ApprovalCard approval={answered} target={shell} />);
	expect(text()).toBe(`${ask.title}Allowed`);
	card.rerender(
		<ApprovalCard afterTarget approval={answered} target={shell} />,
	);
	expect(text()).toBe("Allowed");
});

test("an answered question in a read-only chat shows its answer", () => {
	const form = {
		message: "Which database?",
		fields: [{ id: "database", input: "text" as const, title: "Database" }],
	};
	render(
		<ApprovalCard
			afterTarget
			approval={{
				...ask,
				title: form.message,
				form,
				status: "answered",
				decision: { type: "form", values: { database: "SQLite" } },
			}}
		/>,
	);
	expect(text()).toBe("Which database?DatabaseSQLite");
});
