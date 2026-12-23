import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopyIcon, DownloadIcon, PlayIcon, RefreshCwIcon } from "lucide-react";
import { fn } from "storybook/test";
import {
	Artifact,
	ArtifactAction,
	ArtifactActions,
	ArtifactClose,
	ArtifactContent,
	ArtifactDescription,
	ArtifactHeader,
	ArtifactTitle,
} from "./artifact";

const MIGRATION_SQL = `ALTER TABLE "workspaces" ADD COLUMN "archived_at" timestamp with time zone;
CREATE INDEX "workspaces_archived_at_idx" ON "workspaces" ("archived_at");`;

const RELEASE_NOTES = [
	"Cloud workspaces restart from the sidebar without a new checkout.",
	"The usage page shows the allowance and the overage as two rows.",
	"Checkout errors are shown when the upgrade request cannot reach the API.",
	"Sparse clones keep the marketplace manifest on git 2.39 and older.",
	"The host service sends every Sentry envelope to both destinations.",
	"Archived workspaces can be restored for 30 days.",
	"Terminal scrollback is kept when a pane moves to another tab.",
	"The model picker remembers the last model for each agent.",
	"Diff view folds unchanged regions longer than 20 lines.",
	"Mobile shows a live activity while an agent is working.",
];

const meta = {
	title: "AI Elements/Artifact",
	component: Artifact,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Artifact>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	render: () => (
		<Artifact>
			<ArtifactHeader>
				<div>
					<ArtifactTitle>0042_add_workspace_archived_at.sql</ArtifactTitle>
					<ArtifactDescription>
						Migration generated from packages/db/src/schema/workspaces.ts
					</ArtifactDescription>
				</div>
				<ArtifactActions>
					<ArtifactAction icon={CopyIcon} onClick={fn()} tooltip="Copy" />
					<ArtifactAction
						icon={DownloadIcon}
						onClick={fn()}
						tooltip="Download"
					/>
					<ArtifactClose onClick={fn()} />
				</ArtifactActions>
			</ArtifactHeader>
			<ArtifactContent>
				<pre className="whitespace-pre-wrap font-mono text-xs">
					{MIGRATION_SQL}
				</pre>
			</ArtifactContent>
		</Artifact>
	),
};

export const TitleOnly: Story = {
	render: () => (
		<Artifact>
			<ArtifactHeader>
				<ArtifactTitle>Deploy checklist</ArtifactTitle>
			</ArtifactHeader>
			<ArtifactContent>
				<ol className="list-decimal space-y-1 pl-5">
					<li>Merge the migration pull request.</li>
					<li>Wait for the API deploy to finish.</li>
					<li>Run the backfill script against production.</li>
				</ol>
			</ArtifactContent>
		</Artifact>
	),
};

export const LabelledActions: Story = {
	render: () => (
		<Artifact>
			<ArtifactHeader>
				<ArtifactTitle>scripts/backfill-archived-at.ts</ArtifactTitle>
				<ArtifactActions>
					<ArtifactAction label="Run script" onClick={fn()} variant="outline">
						<PlayIcon className="size-4" />
					</ArtifactAction>
					<ArtifactAction
						disabled
						icon={RefreshCwIcon}
						label="Regenerate"
						onClick={fn()}
					/>
				</ArtifactActions>
			</ArtifactHeader>
			<ArtifactContent>
				<pre className="whitespace-pre-wrap font-mono text-xs">
					{`await db
	.update(workspaces)
	.set({ archivedAt: sql\`deleted_at\` })
	.where(isNotNull(workspaces.deletedAt));`}
				</pre>
			</ArtifactContent>
		</Artifact>
	),
};

export const ScrollingContent: Story = {
	render: () => (
		<Artifact className="h-56">
			<ArtifactHeader>
				<div>
					<ArtifactTitle>Release notes draft</ArtifactTitle>
					<ArtifactDescription>Desktop 1.24.0</ArtifactDescription>
				</div>
				<ArtifactClose onClick={fn()} />
			</ArtifactHeader>
			<ArtifactContent>
				<ul className="list-disc space-y-2 pl-5">
					{RELEASE_NOTES.map((note) => (
						<li key={note}>{note}</li>
					))}
				</ul>
			</ArtifactContent>
		</Artifact>
	),
};
