import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { PromptInput } from "@superset/chat-ui/PromptInput";
import { i18n } from "@superset/i18n";
import { cn } from "@superset/ui/utils";
import { expect, fn, within } from "storybook/test";
import {
	CHAT_COLUMN_CLASSNAME,
	CHAT_GUTTER_CLASSNAME,
} from "../../../../constants";
import { TranscriptStage } from "../../../Transcript/fixtureProviders";
import { shortChat } from "../../../Transcript/fixtures";
import { TranscriptLoadState } from "./TranscriptLoadState";

const TRANSCRIPT_HEIGHT = 400;
const loadingChat = msg({ message: "Loading chat" });
const messages = shortChat().snapshot();
const onSubmit = fn();

const meta = {
	component: TranscriptLoadState,
	decorators: [
		(Story, { args, parameters }) => (
			<div
				className="max-w-full overflow-hidden rounded-lg border border-border"
				style={{ width: parameters.paneWidth ?? 640 }}
			>
				<div className="relative" style={{ height: TRANSCRIPT_HEIGHT }}>
					{!args.empty && (
						<TranscriptStage snapshot={messages} height={TRANSCRIPT_HEIGHT} />
					)}
					<Story />
				</div>
				<div className={cn(CHAT_GUTTER_CLASSNAME, "pt-1 pb-5")}>
					<PromptInput
						className={CHAT_COLUMN_CLASSNAME}
						commands={[]}
						mentionProviders={[]}
						onSubmit={onSubmit}
						placeholder={i18n._(
							msg({ message: "Ask the agent, @mention files, run /commands" }),
						)}
					/>
				</div>
			</div>
		),
	],
	args: { empty: true, loading: true },
} satisfies Meta<typeof TranscriptLoadState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SlowLoad: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(i18n._(loadingChat)),
		).toBeVisible();
	},
};

export const SlowLoadNarrow: Story = {
	parameters: { paneWidth: 320 },
	play: SlowLoad.play,
};

export const SkeletonPreview: Story = {
	render: ({ empty, loading }) => (
		<output
			aria-label={i18n._(loadingChat)}
			hidden={!empty || !loading}
			className={cn(
				CHAT_GUTTER_CLASSNAME,
				"pointer-events-none absolute inset-0",
			)}
		>
			<div
				aria-hidden="true"
				className={cn(
					CHAT_COLUMN_CLASSNAME,
					"space-y-6 px-4 pt-4 motion-safe:animate-pulse",
				)}
			>
				<div className="ml-auto h-9 w-3/5 rounded-full bg-foreground/10" />
				<div className="space-y-3">
					<div className="h-2.5 w-11/12 rounded bg-foreground/[0.07]" />
					<div className="h-2.5 w-full rounded bg-foreground/[0.07]" />
					<div className="h-2.5 w-2/3 rounded bg-foreground/[0.07]" />
				</div>
				<div className="ml-auto h-9 w-2/5 rounded-full bg-foreground/10" />
				<div className="space-y-3">
					<div className="h-2.5 w-5/6 rounded bg-foreground/[0.07]" />
					<div className="h-2.5 w-1/2 rounded bg-foreground/[0.07]" />
				</div>
			</div>
		</output>
	),
};

export const SkeletonPreviewNarrow: Story = {
	parameters: { paneWidth: 320 },
	render: SkeletonPreview.render,
};

/** Messages are already on screen, so nothing covers them. */
export const LoadingWithMessages: Story = {
	args: { empty: false },
};

export const Loaded: Story = {
	args: { loading: false },
};
