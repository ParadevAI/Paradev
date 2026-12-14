import type { Meta, StoryObj } from "@storybook/react-native";
import { SCENARIOS } from "../fixtures";
import { PullRequestDescription } from "./PullRequestDescription";

const LONG_BODY = [
	"## What & why",
	"",
	"The mobile diff view rebuilt every row on each changeset poll, so a large",
	"pull request stalled the list for a moment every 30 seconds. This keeps the",
	"rows of files whose contents did not change and rebuilds only the rest.",
	"",
	"## Changes",
	"",
	"- `buildListItems` takes the previous items and reuses them by key",
	"- `useChangesetListItems` compares file hashes, not the whole response",
	"- Section collapse animates only while the user toggles a file",
	"- The char-width probe measures once per font size, not per mount",
	"",
	"## How I tested it",
	"",
	"- [x] Opened a 140-file pull request on an iPhone 12 and scrolled while the poll ran",
	"- [x] Collapsed and expanded sections during a poll",
	"- [x] `bun test` in apps/mobile",
	"- [ ] Android, which has no recycling yet",
	"",
	"## Follow-ups",
	"",
	"Syntax tokens are still computed on the JS thread. Moving them to a worklet",
	"is a separate change.",
].join("\n");

const HTML_BODY = [
	"<!-- Thanks for the pull request! Fill in the sections below. -->",
	"## Summary",
	"",
	'Adds the release notes link to the update banner.<br>Shown only on <a href="https://github.com/superset-sh/superset/releases">stable builds</a>.',
	"",
	'<img width="390" alt="Update banner" src="https://example.com/banner.png">',
	"",
	"<details><summary>Screenshots</summary>Taken on an iPhone 15 Pro.</details>",
].join("\n");

const meta = {
	title: "pull-request/PullRequestDescription",
	component: PullRequestDescription,
	parameters: { fullBleed: true },
	args: { body: SCENARIOS.openReadyNoCi.pullRequest.body },
} satisfies Meta<typeof PullRequestDescription>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Fits in the clamp, so there is no See More. */
export const Short: Story = {};

/** Taller than the clamp: faded out with a See More toggle. */
export const Long: Story = { args: { body: LONG_BODY } };

/** HTML comments, images and tags are stripped before rendering. */
export const WithHtml: Story = { args: { body: HTML_BODY } };
