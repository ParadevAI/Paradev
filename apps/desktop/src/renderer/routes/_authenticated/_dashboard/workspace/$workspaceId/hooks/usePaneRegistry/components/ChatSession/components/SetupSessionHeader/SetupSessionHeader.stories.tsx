import type { Meta, StoryObj } from "@storybook/react-vite";
import type { AppRouter } from "@superset/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, within } from "storybook/test";
import { SetupSessionHeader } from "./SetupSessionHeader";

type EnvironmentAnswer = { name: string } | Error | undefined;

/** Answers `environment.get` from the story; every other call stays pending. */
function environmentLink(answer: EnvironmentAnswer): TRPCLink<AppRouter> {
	return () =>
		({ op }) =>
			observable((observer) => {
				if (op.path !== "environment.get" || answer === undefined) return;
				if (answer instanceof Error) {
					observer.error(TRPCClientError.from(answer));
					return;
				}
				observer.next({
					result: { type: "data", data: { id: "env-1", ...answer } },
				});
				observer.complete();
			});
}

const meta = {
	component: SetupSessionHeader,
	decorators: [
		(Story, { parameters }) => {
			const [queryClient] = useState(() => new QueryClient());
			const [client] = useState(() =>
				cloudTrpc.createClient({
					links: [environmentLink(parameters.environment)],
				}),
			);
			return (
				<QueryClientProvider client={queryClient}>
					<cloudTrpc.Provider client={client} queryClient={queryClient}>
						<div
							className="border"
							data-testid="frame"
							style={{ width: parameters.paneWidth ?? 720 }}
						>
							<Story />
						</div>
					</cloudTrpc.Provider>
				</QueryClientProvider>
			);
		},
	],
	args: { environmentId: "env-1" },
} satisfies Meta<typeof SetupSessionHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

const LONG_NAME =
	"Monorepo with the desktop app, the web app, the API and every worker, on Node 24 and Bun";

export const Loaded: Story = {
	parameters: { environment: { name: "Web app" } },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Web app"),
		).toBeVisible();
	},
};

export const Loading: Story = {};

export const Failed: Story = {
	parameters: { environment: new Error("Environment not found") },
};

export const LongName: Story = {
	parameters: { environment: { name: LONG_NAME } },
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText(LONG_NAME);
		expectSoundLayout(frame(canvasElement));
	},
};

export const UnbrokenNameNarrow: Story = {
	parameters: {
		environment: {
			name: "monorepo-desktop-web-api-workers-node24-bun-0123456789abcdef",
		},
		paneWidth: 320,
	},
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText(/monorepo-desktop/);
		expectSoundLayout(frame(canvasElement));
	},
};
