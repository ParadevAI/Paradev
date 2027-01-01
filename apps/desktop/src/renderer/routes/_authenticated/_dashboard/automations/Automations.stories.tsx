import type { Meta, StoryObj } from "@storybook/react-vite";
import { Alerter } from "@superset/ui/atoms/Alert";
import { Toaster, toast } from "@superset/ui/sonner";
import { createRootRoute } from "@tanstack/react-router";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import {
	type StoryCloudAnswers,
	StoryCloudTrpcProvider,
} from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import {
	expect,
	fireEvent,
	fn,
	userEvent,
	waitFor,
	within,
} from "storybook/test";
import { Route as detail } from "./$automationId/page";
import { Route as list } from "./page";
import { Route as history } from "./runs/page";
import { answers, apiTrpcClient, now, resetRows } from "./storybook/fixtures";

function createRouteTree() {
	const root = createRootRoute();
	const mount = (path: string) => ({ path, getParentRoute: () => root });
	const routes = [
		list.update({ ...list.options, ...mount("automations") }),
		detail.update({
			...detail.options,
			...mount("automations/$automationId"),
		}),
		history.update({ ...history.options, ...mount("automations/runs") }),
	];
	return root.addChildren(routes);
}

function Automations({
	path,
	pending,
	failed,
}: {
	path: string;
	pending?: keyof typeof answers;
	failed?: keyof typeof answers;
}) {
	const responses: StoryCloudAnswers =
		pending || failed ? { ...answers } : answers;
	if (pending) delete responses[pending];
	if (failed) {
		responses[failed] = fn(responses[failed]).mockImplementationOnce(() => {
			throw new Error("Connection lost");
		});
	}
	return (
		<StoryCloudTrpcProvider answers={responses}>
			<div className="flex h-[calc(100vh-3rem)] min-h-0 flex-col bg-background">
				<StoryRouter initialPath={path} createRouteTree={createRouteTree} />
			</div>
		</StoryCloudTrpcProvider>
	);
}
const meta = {
	component: Automations,
	decorators: [
		(Story) => (
			<>
				<Story />
				<Alerter />
			</>
		),
	],
	args: { path: "/automations/digest" },
	beforeEach: ({ parameters }) => {
		resetRows(parameters.empty);
		return freezeTime(now);
	},
} satisfies Meta<typeof Automations>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Editor: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", {
				name: "Default model",
			}),
		).toBeEnabled();
	},
};

export const Loading: Story = {
	args: { pending: "automation.getPrompt" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole("status");
		await expect(
			canvas.getByRole("link", { name: "Automations" }),
		).toBeVisible();
	},
};

export const LoadFailed: Story = {
	args: { failed: "automation.get" },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText(
			/Couldn't load automation: Connection lost/,
		);
	},
};

export const RetryPrompt: Story = {
	args: { failed: "automation.getPrompt" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Try again" }),
		);
		await canvas.findByRole("button", { name: "Save" });
	},
};

export const NotFound: Story = {
	args: { path: "/automations/deleted" },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("Automation not found.");
	},
};

export const WrongOrganization: Story = {
	args: { path: "/automations/other-org" },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("button", {
			name: "Switch organization",
		});
	},
};

export const ArchivedEditor: Story = {
	args: { path: "/automations/archived" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole("button", { name: "Restore" });
		await expect(canvas.getByRole("switch")).toBeDisabled();
	},
};

export const OverviewLoading: Story = {
	args: { path: "/automations", pending: "automation.list" },
};

export const OverviewFailed: Story = {
	args: { path: "/automations", failed: "automation.list" },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("button", { name: "Try again" });
	},
};

export const Overview: Story = {
	args: { path: "/automations" },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("Daily release digest");
	},
};

export const StatsLoading: Story = {
	args: { path: "/automations", pending: "automation.orgRunStats" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Daily release digest");
		await expect(
			canvas.queryByRole("button", { name: /Failed runs/ }),
		).not.toBeInTheDocument();
	},
};

export const RetryStats: Story = {
	args: { path: "/automations", failed: "automation.orgRunStats" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Try again" }),
		);
		await canvas.findByRole("button", { name: /Failed runs/ });
	},
};

export const RunHistoryLoading: Story = {
	args: { path: "/automations/runs", pending: "automation.listOrgRuns" },
};

export const RunHistoryFailed: Story = {
	args: { path: "/automations/runs", failed: "automation.listOrgRuns" },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("button", { name: "Try again" });
	},
};

export const RetryPayload: Story = {
	args: { path: "/automations/runs", failed: "automation.runPayload" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", {
				name: "Show the triggering payload",
			}),
		);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Try again" }),
		);
		await canvas.findByText(/release.created/);
	},
};

export const RunHistory: Story = {
	args: { path: "/automations/runs" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Review flaky tests");
		const status = canvas.getByText("missed");
		const error = canvas.getByRole("button", { name: "Device offline" });
		await expect(error.getBoundingClientRect().top).toBeLessThan(
			status.getBoundingClientRect().bottom,
		);
		await userEvent.click(error);
		const details = await within(document.body).findByRole("dialog");
		await expect(details).toHaveTextContent(/device was offline/i);
		await expect(details).toHaveTextContent("Device offline");
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(details).not.toBeInTheDocument());
		await userEvent.click(canvas.getByRole("button", { name: "Details" }));
		await expect(
			await within(document.body).findByRole("dialog"),
		).toHaveTextContent("The selected agent could not start");
		await userEvent.keyboard("{Escape}");
	},
};

export const NarrowRunHistory: Story = {
	args: RunHistory.args,
	decorators: [
		(Story) => (
			<div className="w-[480px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const reason = await canvas.findByRole("button", {
			name: "Device offline",
		});
		await expect(reason.clientWidth).toBeGreaterThanOrEqual(reason.scrollWidth);
		const rows = canvas.getAllByRole("row").slice(1);
		await expect(new Set(rows.map((row) => row.offsetHeight)).size).toBe(1);
	},
};

export const Empty: Story = {
	args: { path: "/automations" },
	parameters: { empty: true },
};

export const NewAutomation: Story = {
	args: { path: "/automations" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "New automation" }),
		);
		await canvas.findByText("Instructions");
	},
};

async function openPreviousRuns(canvasElement: HTMLElement) {
	const canvas = within(canvasElement);
	await userEvent.click(
		await canvas.findByRole("button", { name: "Run History" }),
	);
	return canvas;
}

export const PreviousRunsLoading: Story = {
	args: { pending: "automation.listOrgRuns" },
	play: async ({ canvasElement }) => {
		const canvas = await openPreviousRuns(canvasElement);
		await expect(await canvas.findByRole("status")).toHaveTextContent(
			"Loading…",
		);
	},
};

export const PreviousRunsFailed: Story = {
	args: { failed: "automation.listOrgRuns" },
	play: async ({ canvasElement }) => {
		const canvas = await openPreviousRuns(canvasElement);
		await canvas.findByRole("button", { name: "Try again" });
		await expect(canvas.getByRole("status")).toHaveTextContent(
			"Couldn't load runs",
		);
	},
};

export const PreviousRunsRetry: Story = {
	args: PreviousRunsFailed.args,
	play: async ({ canvasElement }) => {
		const canvas = await openPreviousRuns(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Try again" }),
		);
		await canvas.findAllByRole("button", { name: /Daily release digest/ });
	},
};

export const PreviousRunsEmpty: Story = {
	args: { path: "/automations/sonnet" },
	play: async ({ canvasElement }) => {
		const canvas = await openPreviousRuns(canvasElement);
		await canvas.findByText("No runs yet");
	},
};

export const PreviousRuns: Story = {
	play: async ({ canvasElement }) => {
		const canvas = await openPreviousRuns(canvasElement);
		await canvas.findAllByRole("button", { name: /Daily release digest/ });
	},
};

function failSecondPage() {
	const list = answers["automation.listOrgRuns"];
	let failed = false;
	answers["automation.listOrgRuns"] = (input) => {
		const page = list(input) as { runs: { id: string }[] };
		if (!(input as { cursor?: string }).cursor)
			return { runs: page.runs.slice(0, 1), nextCursor: "older" };
		if (!failed) {
			failed = true;
			throw new Error("Connection lost");
		}
		return { runs: page.runs.slice(1), nextCursor: null };
	};
	return () => {
		answers["automation.listOrgRuns"] = list;
	};
}

export const RunHistoryPageFailed: Story = {
	args: RunHistory.args,
	beforeEach: failSecondPage,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Load more" }),
		);
		await canvas.findByRole("button", { name: "Try again" });
		await expect(canvas.getByText("Daily release digest")).toBeVisible();
	},
};

export const PreviousRunsPageRetry: Story = {
	beforeEach: failSecondPage,
	play: async ({ canvasElement }) => {
		const canvas = await openPreviousRuns(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Load more" }),
		);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Try again" }),
		);
		await waitFor(() =>
			expect(
				canvas.getAllByRole("button", { name: /Daily release digest/ }),
			).toHaveLength(3),
		);
	},
};

export const Shared: Story = {
	args: { path: "/automations/team" },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", { name: "Sonnet" }),
		).toBeDisabled();
	},
};

export const Archived: Story = {
	args: { path: "/automations" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByRole("tab", { name: "Archived" }));
		await canvas.findByText("Weekly changelog");
	},
};

export const ArchivedRetry: Story = {
	args: { path: "/automations" },
	beforeEach: () => {
		const list = answers["automation.list"];
		let failed = false;
		answers["automation.list"] = (input) => {
			if ((input as { archived?: boolean } | undefined)?.archived && !failed) {
				failed = true;
				throw new Error("Connection lost");
			}
			return list(input);
		};
		return () => {
			answers["automation.list"] = list;
		};
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Daily release digest");
		await userEvent.click(await canvas.findByRole("tab", { name: "Archived" }));
		await userEvent.click(
			await canvas.findByRole("button", { name: "Try again" }),
		);
		await canvas.findByText("Weekly changelog");
	},
};

export const EmptyAfterArchivedRetry: Story = {
	args: ArchivedRetry.args,
	parameters: { empty: true },
	beforeEach: ArchivedRetry.beforeEach,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByRole("tab", { name: "Archived" }));
		const retry = canvas.queryByRole("button", { name: "Try again" });
		if (retry) await userEvent.click(retry);
		await canvas.findByRole("button", { name: "Create manually" });
	},
};

export const ArchiveDetailFailed: Story = {
	beforeEach: () => {
		const archive = apiTrpcClient.automation.archive;
		const original = archive.mutate;
		archive.mutate = async () => {
			throw new Error("Detail archive failed");
		};
		return () => {
			archive.mutate = original;
		};
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const count = toast.getHistory().length;
		await userEvent.click(
			await canvas.findByRole("button", { name: "More actions" }),
		);
		await userEvent.click(
			await within(document.body).findByRole("menuitem", {
				name: "Archive automation",
			}),
		);
		await waitFor(() =>
			expect(toast.getHistory().length).toBeGreaterThan(count),
		);
		const failure = toast.getHistory().at(-1);
		await expect(failure).toMatchObject({ type: "error" });
		await expect(failure && "action" in failure && failure.action).toBeFalsy();
		await expect(
			canvas.getByRole("button", { name: "More actions" }),
		).toBeVisible();
	},
};

export const RestoreWithoutResume: Story = {
	args: { path: "/automations" },
	decorators: [
		(Story) => (
			<>
				<Story />
				<Toaster />
			</>
		),
	],
	beforeEach: () => {
		toast.dismiss();
		const enable = apiTrpcClient.automation.setEnabled;
		const original = enable.mutate;
		enable.mutate = fn<typeof original>().mockRejectedValue(
			new Error("Resume failed"),
		);
		return () => {
			enable.mutate = original;
			toast.dismiss();
		};
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await fireEvent.click(await canvas.findByTitle("Daily release digest"), {
			ctrlKey: true,
		});
		await userEvent.click(canvas.getByRole("button", { name: "Archive" }));
		await waitFor(() =>
			expect(
				canvas.queryByTitle("Daily release digest"),
			).not.toBeInTheDocument(),
		);
		const body = within(document.body);
		await userEvent.click(await body.findByRole("button", { name: "Undo" }));
		await canvas.findByTitle("Daily release digest");
		await body.findByText("Resume failed");
		await body.findByText('Restored "Daily release digest". It is paused.');
		await expect(
			body.queryByRole("button", { name: "Try again" }),
		).not.toBeInTheDocument();
	},
};

export const PartialArchive: Story = {
	args: { path: "/automations" },
	beforeEach: () => {
		const list = answers["automation.list"];
		const archive = apiTrpcClient.automation.archive;
		const mutate = archive.mutate;
		archive.mutate = async (input) => {
			if (input.id === "sonnet") {
				archive.mutate = mutate;
				answers["automation.list"] = (input) => {
					if (!input) {
						answers["automation.list"] = list;
						throw new Error("Refresh failed");
					}
					return list(input);
				};
				throw new Error("Archive failed");
			}
			return mutate(input);
		};
		return () => {
			archive.mutate = mutate;
			answers["automation.list"] = list;
		};
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await fireEvent.click(await canvas.findByText("Daily release digest"), {
			ctrlKey: true,
		});
		await fireEvent.click(await canvas.findByText("Triage production issues"), {
			ctrlKey: true,
		});
		await canvas.findByText("2 selected");
		await userEvent.click(canvas.getByRole("button", { name: "Archive" }));
		await canvas.findByText("1 selected");
		await expect(
			canvas.getByRole("checkbox", { name: "Select Triage production issues" }),
		).toBeChecked();
		await userEvent.click(canvas.getByRole("button", { name: "Archive" }));
		await waitFor(() =>
			expect(
				canvas.queryByText("Triage production issues"),
			).not.toBeInTheDocument(),
		);
	},
};

export const PartialRestore: Story = {
	args: { path: "/automations" },
	beforeEach: async () => {
		await apiTrpcClient.automation.archive.mutate({ id: "digest" });
		const restore = apiTrpcClient.automation.unarchive;
		const mutate = restore.mutate;
		restore.mutate = async (input) => {
			if (input.id === "digest") {
				restore.mutate = mutate;
				throw new Error("Restore failed");
			}
			return mutate(input);
		};
		return () => {
			restore.mutate = mutate;
		};
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByRole("tab", { name: "Archived" }));
		await fireEvent.click(await canvas.findByText("Daily release digest"), {
			ctrlKey: true,
		});
		await fireEvent.click(await canvas.findByText("Weekly changelog"), {
			ctrlKey: true,
		});
		await canvas.findByText("2 selected");
		await userEvent.click(canvas.getByRole("button", { name: "Restore" }));
		await canvas.findByText("1 selected");
		await expect(
			canvas.getByRole("checkbox", { name: "Select Daily release digest" }),
		).toBeChecked();
		await userEvent.click(canvas.getByRole("button", { name: "Restore" }));
		await canvas.findByText("No archived automations");
	},
};

export const Team: Story = {
	args: { path: "/automations" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByRole("tab", { name: /Team/ }));
		await canvas.findByText("Team release notes");
	},
};

export const PromptHistoryListRetry: Story = {
	args: { path: "/automations/digest?history=true" },
	beforeEach: () => {
		const list = apiTrpcClient.automation.versions.list;
		const query = list.query;
		let failed = false;
		list.query = async (input) => {
			if (failed) return query(input);
			failed = true;
			throw new Error("Connection lost");
		};
		return () => {
			list.query = query;
		};
	},
	play: async () => {
		const sheet = within(await within(document.body).findByRole("dialog"));
		const retry = await sheet.findByRole("button", { name: "Try again" });
		await expect(sheet.queryByText("No versions yet.")).not.toBeInTheDocument();
		await userEvent.click(retry);
		await sheet.findByRole("button", { name: /Sam Rivera/, pressed: true });
	},
};

export const PinnedWorkspace: Story = {
	args: { path: "/automations/docs" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Release prep");
		await canvas.findByRole("button", { name: "private-model-v1" });
		await expect(
			canvas.queryByRole("button", { name: "automation" }),
		).not.toBeInTheDocument();
	},
};

export const CloudWorkspace: Story = {
	args: { path: "/automations/cloud" },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("Web app");
	},
};

export const PromptHistory: Story = {
	args: { path: "/automations/digest?history=true" },
	play: async () => {
		await within(document.body).findByRole("dialog", {
			name: /Prompt history/,
		});
	},
};

export const PromptPreviewLoading: Story = {
	args: PromptHistory.args,
	beforeEach: () => {
		const content = apiTrpcClient.automation.versions.getContent;
		const query = content.query;
		const list = apiTrpcClient.automation.versions.list;
		const listQuery = list.query;
		list.query = async (input) => {
			const [latest] = await listQuery(input);
			return [
				latest,
				{
					...latest,
					id: "previous",
					authorName: "Alex Chen",
					updatedAt: new Date("2026-12-02T13:00:00Z"),
				},
			];
		};
		content.query = (input) =>
			input.versionId === "previous" ? new Promise(() => {}) : query(input);
		return () => {
			list.query = listQuery;
			content.query = query;
		};
	},
	play: async () => {
		const sheet = within(await within(document.body).findByRole("dialog"));
		await waitFor(() =>
			expect(sheet.getByRole("button", { name: "Restore" })).toBeEnabled(),
		);
		await userEvent.click(sheet.getByRole("button", { name: /Alex Chen/ }));
		await sheet.findByRole("status");
		await expect(sheet.getByRole("button", { name: "Restore" })).toBeDisabled();
	},
};

export const PromptPreviewRetry: Story = {
	args: PromptHistory.args,
	beforeEach: () => {
		const content = apiTrpcClient.automation.versions.getContent;
		const query = content.query;
		content.query = async () => {
			content.query = query;
			throw new Error("Connection lost");
		};
		return () => {
			content.query = query;
		};
	},
	play: async () => {
		const sheet = within(await within(document.body).findByRole("dialog"));
		const retry = await sheet.findByRole("button", { name: "Try again" });
		const restore = sheet.getByRole("button", { name: "Restore" });
		await expect(restore).toBeDisabled();
		await userEvent.click(retry);
		await waitFor(() => expect(restore).toBeEnabled());
	},
};

export const RetryReadOnlyConnections: Story = {
	args: { path: "/automations/team", failed: "integration.connectionStatus" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Couldn't check connected accounts.");
		const retry = canvas.getByRole("button", { name: "Try again" });
		await expect(retry).toBeEnabled();
		await userEvent.click(retry);
		await waitFor(() => expect(retry).not.toBeInTheDocument());
		await expect(canvas.getByRole("button", { name: "Sonnet" })).toBeDisabled();
	},
};

export const RetryConnections: Story = {
	beforeEach: () => {
		const status = answers["integration.connectionStatus"];
		answers["integration.connectionStatus"] = () => {
			throw new Error("Connection lost");
		};
		const get = answers["automation.get"];
		answers["automation.get"] = (input) => ({
			...(get(input) as object),
			triggers: [
				{ id: "hook", connectionId: null, config: { kind: "webhook" } },
				{
					id: "trigger",
					connectionId: "work",
					config: {
						kind: "slack",
						event: "message_in_channel",
						messageFilter: null,
						actor: { mode: "any" },
						channels: { mode: "list", ids: ["general"] },
						completionReaction: "white_check_mark",
					},
				},
			],
		});
		return () => {
			answers["integration.connectionStatus"] = status;
			answers["automation.get"] = get;
		};
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Couldn't check connected accounts.");
		await expect(
			canvas.queryByText(/no longer connected/),
		).not.toBeInTheDocument();
		await expect(canvas.queryByText("Unknown account")).not.toBeInTheDocument();
		await expect(
			canvas.getByRole("button", { name: "Add Trigger" }),
		).toBeEnabled();
		await expect(
			canvas.queryByText("Requires connection"),
		).not.toBeInTheDocument();
		await userEvent.click(await canvas.findByText(/^Review the last 24 hours/));
		await userEvent.keyboard("Draft");
		await userEvent.click(canvas.getByRole("button", { name: "Save" }));

		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled(),
		);
		await expect(
			answers["automation.getPrompt"]({ id: "digest" }),
		).toMatchObject({ prompt: expect.stringContaining("Draft") });
		const update = apiTrpcClient.automation.update.mutate;
		const calls = update.mock.calls.length;
		await userEvent.click(
			canvas.getAllByRole("button", { name: "Remove trigger" })[0],
		);
		await userEvent.click(canvas.getByRole("button", { name: "Save" }));
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled(),
		);
		await expect(update).toHaveBeenCalledTimes(calls);
		answers["integration.connectionStatus"] = () => ({});
		await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
		await waitFor(() =>
			expect(
				canvas.queryByText("Couldn't check connected accounts."),
			).not.toBeInTheDocument(),
		);
		await canvas.findByText("Requires connection");
	},
};

export const AddTrigger: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", { name: "Add Trigger" }),
		);
		await within(document.body).findByPlaceholderText("Search triggers...");
	},
};

async function openAgentMenu(canvasElement: HTMLElement) {
	const canvas = within(canvasElement);
	await canvas.findByRole("button", { name: "Sonnet" });
	await userEvent.click(await canvas.findByRole("button", { name: "Claude" }));
	return within(document.body).findByRole("menuitem", { name: "Codex" });
}

async function openCodexModels(canvasElement: HTMLElement) {
	await userEvent.click(await openAgentMenu(canvasElement));
	await userEvent.click(
		await within(canvasElement).findByRole("button", { name: "Default model" }),
	);
	return within(document.body).findByRole("menuitem", {
		name: /GPT-6.3 Astra/,
	});
}

async function openTags(canvasElement: HTMLElement) {
	const menu = within(document.body);
	await userEvent.click(await openCodexModels(canvasElement));
	await waitFor(() => expect(menu.queryByRole("menu")).not.toBeInTheDocument());
	await userEvent.click(
		await within(canvasElement).findByRole("button", { name: "automation" }),
	);
	return menu.findByPlaceholderText("Add tag…");
}

const triage = { path: "/automations/sonnet" };

export const RestorePrompt: Story = {
	args: { path: "/automations/digest?history=true" },
	beforeEach: () => {
		const versions = apiTrpcClient.automation.versions;
		const getContent = versions.getContent.query;
		const restore = versions.restore.mutate;
		const previous = "Summarize the last three releases.";
		versions.getContent.query = async () => ({ content: previous });
		restore.mockImplementation(async ({ versionId }: { versionId: string }) => {
			await apiTrpcClient.automation.update.mutate({
				id: "digest",
				prompt: previous,
			});
			return { id: versionId, content: previous };
		});
		return () => {
			versions.getContent.query = getContent;
			restore.mockReset();
		};
	},
	play: async ({ canvasElement }) => {
		const body = within(document.body);
		const sheet = within(
			await body.findByRole("dialog", { name: /Prompt history/ }),
		);
		await sheet.findByText("Summarize the last three releases.");
		await waitFor(() =>
			expect(sheet.getByRole("button", { name: "Restore" })).toBeEnabled(),
		);
		await userEvent.click(sheet.getByRole("button", { name: "Restore" }));
		const confirm = await body.findByRole("dialog", {
			name: "Restore this version?",
		});
		await userEvent.click(
			within(confirm).getByRole("button", { name: "Restore" }),
		);
		await waitFor(() => expect(confirm).not.toBeInTheDocument());
		await userEvent.click(sheet.getByRole("button", { name: "Close" }));
		await within(canvasElement).findByText(
			"Summarize the last three releases.",
		);
	},
};

export const AgentSelection: Story = {
	args: triage,
	play: async ({ canvasElement }) => {
		await openAgentMenu(canvasElement);
	},
};

async function editPrompt(canvasElement: HTMLElement) {
	const canvas = within(canvasElement);
	await canvas.findByRole("button", { name: "More actions" });
	const prompt = await canvas.findByText(/^Review the last 24 hours/);
	await userEvent.click(prompt);
	await userEvent.keyboard("Draft");
	await waitFor(() =>
		expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled(),
	);
	return canvas;
}

export const UnsavedPrompt: Story = {
	play: async ({ canvasElement }) => {
		const canvas = await editPrompt(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
		const body = within(document.body);
		await userEvent.click(
			await body.findByRole("menuitem", { name: "Prompt history" }),
		);
		const sheet = within(await body.findByRole("dialog"));
		await sheet.findByRole("button", { name: /Sam Rivera/, pressed: true });
		await sheet.findByText("Unsaved changes");
		await expect(sheet.getByRole("button", { name: "Restore" })).toBeDisabled();
	},
};

export const ModelSelection: Story = {
	args: triage,
	play: async ({ canvasElement }) => {
		await openCodexModels(canvasElement);
	},
};

export const WorkspaceTags: Story = {
	args: triage,
	play: async ({ canvasElement }) => {
		await openTags(canvasElement);
	},
};

export const SavedSettings: Story = {
	args: triage,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const menu = within(document.body);
		const input = await openTags(canvasElement);
		await fireEvent.change(input, { target: { value: "Triage" } });
		await fireEvent.keyDown(input, { key: "Enter" });
		await menu.findByRole("menuitemcheckbox", {
			name: "triage",
			checked: true,
		});
		await userEvent.click(
			await menu.findByRole("menuitemcheckbox", { name: "automation" }),
		);
		await waitFor(() =>
			expect(menu.queryByRole("menu")).not.toBeInTheDocument(),
		);
		await userEvent.click(await canvas.findByRole("button", { name: "Save" }));
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled(),
		);
		await userEvent.click(
			await canvas.findByRole("link", { name: "Automations" }),
		);
		await userEvent.click(await canvas.findByText("Triage production issues"));
		await expect(
			await canvas.findByRole("button", { name: "GPT-6.3 Astra" }),
		).toBeEnabled();
		await expect(
			await canvas.findByRole("button", { name: "triage" }),
		).toBeEnabled();
	},
};

export const SwitchFromModelPicker: Story = {
	args: triage,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const menu = within(document.body);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Sonnet" }),
		);
		await userEvent.click(await menu.findByRole("tab", { name: "Codex" }));
		await fireEvent.change(
			await menu.findByRole("textbox", { name: "Search models" }),
			{ target: { value: "Astra" } },
		);
		await expect(
			menu.queryByRole("menuitem", { name: /GPT-6.2 Sol/ }),
		).not.toBeInTheDocument();
		await userEvent.click(
			await menu.findByRole("menuitem", { name: /GPT-6.3 Astra/ }),
		);
		await canvas.findByRole("button", { name: "Codex" });
		await userEvent.click(
			await canvas.findByRole("button", { name: "GPT-6.3 Astra" }),
		);
		await userEvent.click(
			await menu.findByRole("menuitem", { name: /Default model/ }),
		);
		await canvas.findByRole("button", { name: "Default model" });
	},
};

export const ProjectChange: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const header = within(await canvas.findByRole("banner"));
		await expect(header.getByRole("button", { name: "Save" })).toBeDisabled();
		await canvas.findByText("Sam Rivera");
		await userEvent.click(
			await canvas.findByRole("button", { name: /paradev/i }),
		);
		await userEvent.click(
			await within(document.body).findByRole("option", { name: /Docs site/ }),
		);
		await canvas.findByRole("button", { name: /Docs site/ });
		await expect(header.getByRole("button", { name: "Save" })).toBeEnabled();

		await expect(
			header.getByRole("button", { name: "Run now" }),
		).toBeInTheDocument();
	},
};

export const DiscardProjectChange: Story = {
	play: async (context) => {
		await ProjectChange.play?.(context);
		const canvas = within(context.canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
		await userEvent.click(
			await within(document.body).findByRole("menuitem", { name: "Discard" }),
		);
		await canvas.findByRole("button", { name: /paradev/i });
		await expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled();
	},
};

export const SelectOnAutomaticHost: Story = {
	args: triage,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Sonnet" }),
		);
		await userEvent.click(await within(document.body).findByText("Opus"));
		await userEvent.click(await canvas.findByRole("button", { name: "Save" }));
		await waitFor(() =>
			expect(apiTrpcClient.automation.update.mutate).toHaveBeenLastCalledWith(
				expect.objectContaining({
					id: "sonnet",
					targetHostId: "local",
					model: "opus",
				}),
			),
		);
	},
};

export const PinnedModelContinuation: Story = {
	args: { path: "/automations/docs" },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", { name: "Continue" }),
		);
		await within(document.body).findByText(
			"Only a live chat using the selected model can continue",
		);
	},
};

export const RefreshUnavailable: Story = {
	args: triage,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Sonnet" }),
		);
		await userEvent.click(await within(document.body).findByText("Opus"));
		const save = canvas.getByRole("button", { name: "Save" });
		const original = answers["automation.get"];
		const calls = apiTrpcClient.automation.update.mutate.mock.calls.length;
		answers["automation.get"] = (input) => {
			if (apiTrpcClient.automation.update.mutate.mock.calls.length > calls)
				throw new Error("Offline");
			return original(input);
		};
		try {
			await userEvent.click(save);
			await waitFor(() =>
				expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled(),
			);
			await expect(canvas.getByRole("button", { name: "Opus" })).toBeVisible();
			await userEvent.click(canvas.getByRole("button", { name: /paradev/i }));
			await userEvent.click(
				await within(document.body).findByRole("option", { name: /Docs site/ }),
			);
			await userEvent.click(canvas.getByRole("button", { name: "Save" }));
			await waitFor(() =>
				expect(apiTrpcClient.automation.update.mutate).toHaveBeenLastCalledWith(
					{ id: "sonnet", v2ProjectId: "docs-site" },
				),
			);
		} finally {
			answers["automation.get"] = original;
		}
	},
};

export const SavedTriggerRefresh: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Add Trigger" }),
		);
		const menu = within(document.body);
		await fireEvent.change(
			await menu.findByPlaceholderText("Search triggers..."),
			{ target: { value: "Hourly" } },
		);
		await userEvent.click(
			await menu.findByRole("menuitem", { name: /Hourly/ }),
		);
		const original = answers["automation.get"];
		answers["automation.get"] = () => {
			throw new Error("Offline");
		};
		try {
			await userEvent.click(canvas.getByRole("button", { name: "Save" }));
			await canvas.findByRole("button", { name: "Refresh" });
			await expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled();
			await expect(
				canvas.getByRole("button", { name: "Add Trigger" }),
			).toBeDisabled();
		} finally {
			answers["automation.get"] = original;
		}
		const calls = apiTrpcClient.automation.update.mutate.mock.calls.length;
		await userEvent.click(canvas.getByRole("button", { name: "Refresh" }));
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Add Trigger" })).toBeEnabled(),
		);
		await expect(apiTrpcClient.automation.update.mutate).toHaveBeenCalledTimes(
			calls,
		);
		const remove = canvas.getAllByRole("button", { name: "Remove trigger" });
		await expect(remove).toHaveLength(2);
		await userEvent.click(remove[0]);
		await userEvent.click(canvas.getByRole("button", { name: "Save" }));
		await waitFor(() =>
			expect(apiTrpcClient.automation.update.mutate).toHaveBeenLastCalledWith({
				id: "digest",
				triggers: [expect.objectContaining({ id: "saved-1" })],
			}),
		);
	},
};

export const AgentChangedElsewhere: Story = {
	args: triage,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Sonnet" }),
		);
		await userEvent.click(await within(document.body).findByText("Opus"));
		await userEvent.click(canvas.getByRole("button", { name: "Claude" }));
		await userEvent.click(
			await within(document.body).findByRole("menuitem", { name: "Claude" }),
		);
		const update = apiTrpcClient.automation.update.mutate;
		await update({ id: "sonnet", agent: "codex", model: "gpt-6.3-astra" });
		await userEvent.click(
			canvas.getByRole("switch", { name: "Pause automation" }),
		);
		await canvas.findByRole("switch", { name: "Resume automation" });
		const calls = update.mock.calls.length;
		for (const attempt of [1, 2]) {
			await userEvent.click(canvas.getByRole("button", { name: "Save" }));
			await waitFor(() =>
				expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled(),
			);
			await expect(canvas.getByRole("button", { name: "Opus" })).toBeVisible();
			await expect(
				update,
				`No write on attempt ${attempt}`,
			).toHaveBeenCalledTimes(calls);
		}
		await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
		await userEvent.click(
			await within(document.body).findByRole("menuitem", { name: "Discard" }),
		);
		await canvas.findByRole("button", { name: "Codex" });
		await expect(update).toHaveBeenCalledTimes(calls);
	},
};

export const CancelAndDiscardDraft: Story = {
	play: async ({ canvasElement }) => {
		const canvas = await editPrompt(canvasElement);
		const body = within(document.body);
		const back = canvas.getByRole("link", { name: "Automations" });
		await userEvent.click(back);
		await userEvent.click(await body.findByRole("button", { name: "Cancel" }));
		await waitFor(() =>
			expect(body.queryByRole("dialog")).not.toBeInTheDocument(),
		);
		await expect(canvas.getByText(/Draft/)).toBeVisible();
		await userEvent.click(back);
		await userEvent.click(await body.findByRole("button", { name: "Discard" }));
		await canvas.findByRole("button", { name: "New automation" });
		await waitFor(() =>
			expect(
				within(document.body).queryByRole("dialog"),
			).not.toBeInTheDocument(),
		);
		await userEvent.click(await canvas.findByText("Daily release digest"));
		await canvas.findByText(/^Review the last 24 hours/);
		await expect(canvas.queryByText(/Draft/)).not.toBeInTheDocument();
	},
};

export const UnchangedTitle: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByText("Daily release digest", { selector: "p" }),
		);
		await userEvent.click(canvas.getByText("Instructions"));
		await expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled();
		await userEvent.click(canvas.getByRole("link", { name: "Automations" }));
		await canvas.findByRole("button", { name: "New automation" });
	},
};

export const SaveBeforeLeaving: Story = {
	play: async ({ canvasElement }) => {
		const canvas = await editPrompt(canvasElement);
		await userEvent.click(canvas.getByRole("link", { name: "Automations" }));
		const dialog = within(await within(document.body).findByRole("dialog"));
		await userEvent.click(dialog.getByRole("button", { name: "Save" }));
		await canvas.findByRole("button", { name: "New automation" });
		await waitFor(() =>
			expect(
				within(document.body).queryByRole("dialog"),
			).not.toBeInTheDocument(),
		);
		await userEvent.click(await canvas.findByText("Daily release digest"));
		await canvas.findByText(/Draft/);
	},
};

export const SaveAndRun: Story = {
	play: async ({ canvasElement }) => {
		const canvas = await editPrompt(canvasElement);
		const run = apiTrpcClient.automation.runNow.mutate;
		run.mockClear();
		await userEvent.click(canvas.getByRole("button", { name: "Run now" }));
		const dialog = within(await within(document.body).findByRole("dialog"));
		await expect(run).not.toHaveBeenCalled();
		await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
		await waitFor(() =>
			expect(
				within(document.body).queryByRole("dialog"),
			).not.toBeInTheDocument(),
		);
		await expect(run).not.toHaveBeenCalled();
		await expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled();
		await userEvent.click(canvas.getByRole("button", { name: "Run now" }));
		await userEvent.click(
			await within(document.body).findByRole("button", {
				name: "Save and run",
			}),
		);
		await waitFor(() => expect(run).toHaveBeenCalledWith({ id: "digest" }));
		await expect(
			answers["automation.getPrompt"]({ id: "digest" }),
		).toMatchObject({ prompt: expect.stringContaining("Draft") });
	},
};

export const SaveBeforeRunFailed: Story = {
	play: async ({ canvasElement }) => {
		const canvas = await editPrompt(canvasElement);
		const run = apiTrpcClient.automation.runNow.mutate;
		run.mockClear();
		apiTrpcClient.automation.update.mutate.mockRejectedValueOnce(
			new Error("Save failed"),
		);
		await userEvent.click(canvas.getByRole("button", { name: "Run now" }));
		const body = within(document.body);
		await userEvent.click(
			await body.findByRole("button", { name: "Save and run" }),
		);
		await waitFor(() =>
			expect(body.queryByRole("dialog")).not.toBeInTheDocument(),
		);
		await expect(run).not.toHaveBeenCalled();
		await expect(canvas.getByText(/Draft/)).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled();
	},
};
