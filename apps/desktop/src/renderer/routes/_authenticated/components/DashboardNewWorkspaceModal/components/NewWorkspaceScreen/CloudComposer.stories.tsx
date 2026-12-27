import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { ProFeaturesDialog } from "@superset/ui/pro-features-dialog";
import { useState } from "react";
import {
	LuArrowUp,
	LuCheck,
	LuChevronDown,
	LuFolderGit2,
	LuGitBranch,
	LuLaptop,
	LuRotateCcw,
} from "react-icons/lu";
import { SiClaude } from "react-icons/si";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";
import { expect, fn, userEvent, within } from "storybook/test";
import { CloudDeviceOption } from "../DashboardNewWorkspaceForm/components/DevicePicker/components/CloudDeviceOption";
import { CloudShortcutPill } from "./components/CloudShortcutPill";
import { SupersetIcon } from "./components/SupersetIcon";
import { WorkspaceComposerLayout } from "./components/WorkspaceComposerLayout";
import { cloudEntryState, selectCloud } from "./utils/cloudEntryState";

function CloudComposer({
	draft,
	plan,
	narrow = false,
	compact = false,
}: {
	draft: string;
	narrow?: boolean;
	compact?: boolean;
	plan: "Free" | "Pro" | "Checking";
}) {
	const access = cloudEntryState({
		plan: plan === "Checking" ? undefined : plan === "Pro" ? "pro" : "free",
		available: plan === "Checking" ? undefined : plan === "Pro",
		failed: false,
	});
	const locked = access === "locked";
	const checking = access === "checking";
	const [upgrade, setUpgrade] = useState(false);
	const [prompt, setPrompt] = useState(draft);
	const [cloud, setCloud] = useState(false);
	const [review, setReview] = useState(false);
	const [submitted, setSubmitted] = useState(false);
	const [dismissed, setDismissed] = useState(false);
	const [ready, setReady] = useState(false);
	const choose = (remote: boolean) => {
		if (
			remote &&
			!selectCloud(access, { onUpgrade: () => setUpgrade(true), onRetry: fn() })
		)
			return;
		setCloud(remote);
		setReview(false);
		setSubmitted(false);
	};
	const reset = () => {
		choose(false);
		setPrompt(draft);
		setReady(false);
		setDismissed(false);
	};
	const suggestionsActive = !prompt.trim();
	const needsSetup = cloud && !ready;
	const sendLabel = needsSetup
		? "Review Cloud setup before sending"
		: cloud
			? "Start in Cloud"
			: "Start locally";
	return (
		<main
			className="relative mx-auto flex h-[calc(100dvh-3rem)] w-full max-w-[640px] flex-col text-sm [container-type:size]"
			style={{
				maxWidth: compact ? 480 : narrow ? 463 : undefined,
				height: compact ? 348 : undefined,
			}}
		>
			{upgrade && (
				<ProFeaturesDialog
					highlightedFeatureId="cloud-workspaces"
					selectedFeatureId="cloud-workspaces"
					onOpenChange={setUpgrade}
					onSelectFeature={fn()}
					onUpgrade={fn()}
					open
				/>
			)}
			<header className="absolute inset-x-4 top-4 flex items-center justify-between text-muted-foreground text-xs">
				<div className="flex items-center gap-2">
					<SupersetIcon className="w-7 text-foreground" />
					<span>New workspace</span>
				</div>
				<div className="flex items-center">
					<button
						type="button"
						className="flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-accent hover:text-foreground"
						onClick={reset}
					>
						<LuRotateCcw />
						Reset preview
					</button>
				</div>
			</header>
			<WorkspaceComposerLayout
				action={
					!checking &&
					!cloud &&
					!dismissed && (
						<CloudShortcutPill
							locked={locked}
							onSelect={() => choose(true)}
							onDismiss={() => setDismissed(true)}
						/>
					)
				}
			>
				<div className="mb-2.5 flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[13px] text-muted-foreground">
					<span className="flex items-center gap-1.5">
						<LuFolderGit2 className="size-4" />
						superset
					</span>
					<span className="flex items-center gap-1.5">
						<LuGitBranch className="size-3.5" />
						main
					</span>
					<DropdownMenu>
						<DropdownMenuTrigger className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-accent hover:text-foreground data-[state=open]:bg-accent">
							{cloud ? (
								<CloudGlyph className="size-4" />
							) : (
								<LuLaptop className="size-4" />
							)}
							{cloud ? "Cloud" : "This Mac"}
							<LuChevronDown className="size-3" />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="start" className="w-48">
							<CloudDeviceOption
								workspace
								locked={locked}
								disabled={checking}
								selected={cloud}
								onSelect={() => choose(true)}
							/>
							<DropdownMenuItem onSelect={() => choose(false)}>
								<LuLaptop className="size-4" />
								<span className="flex-1">This Mac</span>
								{!cloud && <LuCheck className="size-4" />}
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
				<div className="rounded-2xl border border-border bg-muted/50 p-3 shadow-sm focus-within:border-muted-foreground/50">
					<textarea
						rows={3}
						value={prompt}
						aria-label="Task"
						placeholder="Do anything in Paradev"
						onChange={(e) => {
							setPrompt(e.target.value);
							setSubmitted(false);
						}}
						className="block w-full resize-none bg-transparent px-1 text-sm leading-relaxed outline-none"
					/>
					<div className="flex items-center justify-end gap-3 pt-3">
						<span className="flex items-center gap-1.5 pl-1 text-muted-foreground text-xs">
							<span aria-hidden="true" className="text-orange-500">
								<SiClaude className="size-3.5" />
							</span>
							Opus 5.6
						</span>
						<button
							type="button"
							disabled={!prompt.trim() || submitted || review}
							onClick={() =>
								needsSetup ? setReview(true) : setSubmitted(true)
							}
							aria-label={sendLabel}
							title={sendLabel}
							className="flex size-7 items-center justify-center rounded-full bg-foreground text-background hover:opacity-90 disabled:opacity-50"
						>
							<LuArrowUp className="size-4" />
						</button>
					</div>
				</div>
				<div aria-live="polite" className="mt-3">
					{submitted ? (
						<p className="px-1 text-muted-foreground text-xs">
							Preview complete. No task was sent.
						</p>
					) : !cloud ? (
						suggestionsActive ? (
							<button
								type="button"
								className="px-1 text-muted-foreground text-sm"
								onClick={() => setPrompt("Investigate failing CI checks")}
							>
								Investigate failing CI checks
							</button>
						) : null
					) : review ? (
						<div className="space-y-3 rounded-xl border border-border p-4 text-[13px]">
							<h2 className="font-medium">Set up Cloud for superset</h2>
							<p className="flex items-center gap-2">
								<LuCheck className="text-emerald-500" />
								GitHub repository connected
							</p>
							<p className="flex items-center gap-2">
								<LuCheck className="text-emerald-500" />
								Claude account connected
							</p>
							<div className="flex flex-wrap justify-end gap-2 border-border border-t pt-3 text-xs">
								<button
									type="button"
									className="rounded-md px-3 py-2 hover:bg-muted"
									onClick={() => setReview(false)}
								>
									Back to draft
								</button>
								<button
									type="button"
									className="rounded-md bg-foreground px-3 py-2 text-background"
									onClick={() => {
										setReady(true);
										setReview(false);
									}}
								>
									Use this setup
								</button>
							</div>
						</div>
					) : (
						<div className="flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
							{!ready && (
								<button
									type="button"
									className="rounded-full border border-border px-3 py-1 text-[13px] text-foreground hover:bg-accent"
									onClick={() => setReview(true)}
								>
									Review setup
								</button>
							)}
							{ready ? "Ready to run in Cloud" : "Included with Pro"}
						</div>
					)}
				</div>
			</WorkspaceComposerLayout>
			<footer className="mt-auto text-center text-muted-foreground text-xs">
				Interactive preview · No compute or credits used
			</footer>
		</main>
	);
}

const meta = {
	component: CloudComposer,
	parameters: { layout: "fullscreen" },
	args: {
		plan: "Pro",
		draft: "Investigate the failing CI checks and report the likely cause.",
	},
} satisfies Meta<typeof CloudComposer>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LocalDraft: Story = {};
export const Free: Story = {
	args: { plan: "Free" },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const page = within(document.body);
		await userEvent.click(canvas.getByRole("button", { name: "This Mac" }));
		await userEvent.click(
			await page.findByRole("menuitem", { name: /Run in Cloud.*Pro/ }),
		);
		const dialog = await page.findByRole("dialog");
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Cancel" }),
		);
		await expect(canvas.getByRole("textbox")).toHaveValue(args.draft);
		await userEvent.click(canvas.getByRole("button", { name: "This Mac" }));
		await page.findByRole("menuitem", { name: /Cloud.*Pro/ });
	},
};
export const CheckingPlan: Story = {
	args: { plan: "Checking" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.queryByRole("button", { name: /Run in Cloud/ }),
		).toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: "This Mac" }));
		await expect(
			await within(document.body).findByRole("menuitem", {
				name: "Run in Cloud",
			}),
		).toHaveAttribute("aria-disabled", "true");
	},
};
export const Pro: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "This Mac" }));
		await userEvent.click(
			await within(document.body).findByRole("menuitem", {
				name: "Run in Cloud",
			}),
		);
		await expect(canvas.getByRole("button", { name: "Cloud" })).toBeVisible();
		await expect(canvas.getByRole("textbox")).toHaveValue(args.draft);
		await expect(
			canvas.queryByRole("button", { name: "Run in Cloud" }),
		).toBeNull();
	},
};
export const RunOnMenu: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "This Mac" }),
		);
		await within(document.body).findByRole("menuitem", {
			name: "Run in Cloud",
		});
	},
};
export const ReviewSetup: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "This Mac" }));
		await userEvent.click(
			await within(document.body).findByRole("menuitem", {
				name: "Run in Cloud",
			}),
		);
		await userEvent.click(canvas.getByRole("button", { name: "Review setup" }));
	},
};

export const DismissShortcut: Story = {
	args: { draft: "", narrow: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Hide Run in Cloud shortcut" }),
		);
		await expect(
			canvas.queryByRole("button", { name: /Run in Cloud/ }),
		).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Investigate failing CI checks" }),
		);
		await expect(
			canvas.queryByRole("button", { name: /Run in Cloud/ }),
		).toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: "This Mac" }));
		const items = await within(document.body).findAllByRole("menuitem");
		await expect(items[0]).toHaveAccessibleName("Run in Cloud");
	},
};

export const CenteredCloud: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Run in Cloud" }));
		await expect(canvas.getByRole("button", { name: "Cloud" })).toBeVisible();
		await expect(canvas.getByRole("textbox")).toHaveValue(args.draft);
	},
};

export const MinimumWindow: Story = {
	args: { draft: "", compact: true, plan: "Free" },
	play: async ({ canvasElement }) => {
		const pane = within(canvasElement).getByRole("main");
		await expect(pane.scrollHeight).toBeLessThanOrEqual(pane.clientHeight);
		await expect(pane.scrollWidth).toBeLessThanOrEqual(pane.clientWidth);
	},
};
