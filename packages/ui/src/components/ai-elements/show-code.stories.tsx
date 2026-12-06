import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ShowCode } from "./show-code";

const BACKOFF = `export function backoffDelay(attempt: number, random: () => number): number {
	const base = Math.min(30_000, 500 * 2 ** attempt);
	return Math.round(base / 2 + (base / 2) * random());
}

export async function withRetry<T>(run: () => Promise<T>, attempts = 5): Promise<T> {
	let lastError: unknown;
	for (let attempt = 0; attempt < attempts; attempt++) {
		try {
			return await run();
		} catch (error) {
			lastError = error;
		}
	}
	throw lastError;
}`;

const LONG_SCRIPT = Array.from({ length: 40 }, (_, index) => {
	const step = String(index + 1).padStart(2, "0");
	return `echo "[${step}/40] building package ${step}" && bun run --cwd packages/pkg-${step} build`;
}).join("\n");

const meta = {
	title: "AI Elements/ShowCode",
	component: ShowCode,
	args: { code: BACKOFF, language: "typescript" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof ShowCode>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LanguageLabel: Story = {};

export const FileWithLineRange: Story = {
	args: {
		filename: "packages/shared/src/retry/retry.ts",
		lineRange: "42–57",
		startLine: 42,
		onOpen: fn(),
	},
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open" }),
		);
		await expect(args.onOpen).toHaveBeenCalledTimes(1);
	},
};

export const NoLineNumbers: Story = {
	args: {
		code: "bun install\nbun run --cwd apps/storybook generate\nbun run storybook",
		language: "bash",
		showLineNumbers: false,
	},
};

export const Uncolored: Story = {
	args: { filename: "retry.ts", colorize: false },
};

export const Truncated: Story = {
	args: { code: LONG_SCRIPT, language: "bash" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("button", { name: "Expand" })).toBeVisible();
		const showMore = canvas.getByRole("button", { name: "Show more" });
		await expect(showMore).toBeVisible();
		const codeArea = showMore.parentElement?.previousElementSibling;
		await expect(showMore.getBoundingClientRect().top).toBeGreaterThanOrEqual(
			codeArea?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY,
		);
	},
};

export const ExpandedLongCode: Story = {
	args: { code: LONG_SCRIPT, language: "bash" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Show more" }));
		await expect(
			await canvas.findByRole("button", { name: "Show less" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Collapse" }),
		).toBeVisible();
	},
};

export const LowTruncationThreshold: Story = {
	args: { code: BACKOFF.split("\n").slice(5).join("\n"), maxLines: 5 },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Show more" }),
		).toBeVisible();
	},
};
