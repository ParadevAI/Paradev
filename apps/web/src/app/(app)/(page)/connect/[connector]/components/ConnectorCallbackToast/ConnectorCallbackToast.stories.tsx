import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useEffect, useState } from "react";
import { expect, waitFor, within } from "storybook/test";
import { storyRouter } from "@/lib/storybook/next-navigation";
import { webParameters } from "@/lib/storybook/story-context";
import { ConnectorCallbackToast } from "./ConnectorCallbackToast";

function AfterToaster({ children }: { children: ReactNode }) {
	const [ready, setReady] = useState(false);
	useEffect(() => setReady(true), []);
	return ready ? children : null;
}

const meta = {
	title: "Connect/Callback toast",
	component: ConnectorCallbackToast,
	args: { slug: "linear", plugin: "Linear" },
	decorators: [
		(Story) => (
			<AfterToaster>
				<Story />
			</AfterToaster>
		),
	],
} satisfies Meta<typeof ConnectorCallbackToast>;

export default meta;
type Story = StoryObj<typeof meta>;

async function expectToast(text: string) {
	await waitFor(() =>
		expect(within(document.body).getByText(text)).toBeVisible(),
	);
	await expect(storyRouter.replace).toHaveBeenCalledWith("/connect/linear");
}

export const Connected: Story = {
	parameters: webParameters({ searchParams: { connected: "1" } }),
	play: async () => {
		await expectToast("Connected Linear");
	},
};

export const Declined: Story = {
	parameters: webParameters({ searchParams: { error: "oauth_denied" } }),
	play: async () => {
		await expectToast("You declined the Linear authorization request.");
	},
};

export const LinkExpired: Story = {
	parameters: webParameters({ searchParams: { error: "invalid_state" } }),
	play: async () => {
		await expectToast(
			"That Linear sign-in link expired. Try connecting again.",
		);
	},
};

export const NotConfigured: Story = {
	parameters: webParameters({ searchParams: { error: "not_configured" } }),
	play: async () => {
		await expectToast(
			"Linear has no OAuth client configured on this deployment yet.",
		);
	},
};

export const AlreadyLinkedByOwner: Story = {
	parameters: webParameters({
		searchParams: { error: "account_already_linked", owner: "Jordan Alvarez" },
	}),
	play: async () => {
		await expectToast(
			"This Linear account is already connected to another Paradev organization by Jordan Alvarez. Ask them to disconnect it there first.",
		);
	},
};

export const AlreadyLinkedNoOwner: Story = {
	parameters: webParameters({
		searchParams: { error: "account_already_linked" },
	}),
	play: async () => {
		await expectToast(
			"This Linear account is already connected by another Paradev organization.",
		);
	},
};

export const UnknownError: Story = {
	parameters: webParameters({
		searchParams: { error: "token_exchange_failed" },
	}),
	play: async () => {
		await expectToast("Could not connect Linear. Try again.");
	},
};
