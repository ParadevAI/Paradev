import type { Meta, StoryObj } from "@storybook/react-vite";
import { Alerter } from "@superset/ui/atoms/Alert";
import { createRootRoute } from "@tanstack/react-router";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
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

function Automations({ path }: { path: string }) {
	return (
		<StoryCloudTrpcProvider answers={answers}>
			<div className="flex h-[calc(100vh-3rem)] min-h-0 flex-col bg-background">
				<StoryRouter initialPath={path} createRouteTree={createRouteTree} />
			</div>
		</StoryCloudTrpcProvider>
	);
}
const meta = {
	component: Automations,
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

export const Overview: Story = {
	args: { path: "/automations" },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("Daily release digest");
	},
};

export const RunHistory: Story = {
	args: { path: "/automations/runs" },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText("Review flaky tests");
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

export const PreviousRuns: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Run History" }),
		);
		await canvas.findAllByRole("button", { name: /Daily release digest/ });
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

export const Team: Story = {
	args: { path: "/automations" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByRole("tab", { name: /Team/ }));
		await canvas.findByText("Team release notes");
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
	decorators: [
		(Story) => (
			<>
				<Story />
				<Alerter />
			</>
		),
	],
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

export const UnsavedPrompt: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByRole("button", { name: "More actions" });
		const prompt = await canvas.findByText(/^Review the last 24 hours/);
		await userEvent.click(prompt);
		await userEvent.keyboard("Draft");
		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled(),
		);
		await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
		const body = within(document.body);
		await userEvent.click(
			await body.findByRole("menuitem", { name: "Prompt history" }),
		);
		const sheet = within(await body.findByRole("dialog"));
		await sheet.findByRole("button", { name: /Sam Rivera/, pressed: true });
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
