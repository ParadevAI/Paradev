import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { trpcError } from "@/lib/storybook/trpc-react";
import { ConnectorConnect } from "./ConnectorConnect";

const OAUTH = {
	type: "oauth2",
	label: "Sign in with Linear",
	inputs: [],
} as const;

const API_KEY = {
	type: "api_key",
	label: "API key",
	inputs: [
		{
			name: "apiKey",
			label: "Personal API key",
			placeholder: "lin_api_…",
			description: "Create one in Linear under Settings, Security and access.",
			required: true,
			secret: true,
		},
	],
} as const;

const WORK_ACCOUNT = {
	id: "conn_work",
	externalAccountLabel: "Northwind Labs",
	externalUserLabel: "maya@northwind.dev",
	needsReauth: false,
};

const PERSONAL_ACCOUNT = {
	id: "conn_personal",
	externalAccountLabel: "Side Projects",
	externalUserLabel: "maya.chen@fastmail.com",
	needsReauth: true,
};

const meta = {
	title: "Connect/Connector connect",
	component: ConnectorConnect,
	args: {
		slug: "linear",
		displayName: "Linear",
		organizationId: "org_northwind",
		methods: [OAUTH],
		scope: "user",
		connections: [],
	},
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ConnectorConnect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("You control the access")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Connect Linear" }),
		).toBeVisible();
	},
};

export const ApiKeyForm: Story = {
	args: { methods: [API_KEY] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByLabelText("Personal API key")).toHaveAttribute(
			"type",
			"password",
		);
		await expect(
			canvas.getByRole("button", { name: "Connect Linear" }),
		).toBeVisible();
	},
};

export const ChooseMethod: Story = {
	args: { methods: [OAUTH, API_KEY] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "API key" }));
		await expect(canvas.getByLabelText("Personal API key")).toBeVisible();
	},
};

export const ApiKeyConnecting: Story = {
	args: { methods: [API_KEY] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(
			canvas.getByLabelText("Personal API key"),
			"lin_api_7Qx2mN4p",
		);
		await userEvent.click(
			canvas.getByRole("button", { name: "Connect Linear" }),
		);
		await waitFor(() =>
			expect(
				canvas.getByRole("button", { name: "Connecting…" }),
			).toBeDisabled(),
		);
	},
};

export const ApiKeyRejected: Story = {
	args: { methods: [API_KEY] },
	parameters: webParameters({
		trpc: {
			"connectors.connectApiKey": trpcError(
				"Linear rejected this API key. Check that it has not been revoked.",
			),
		},
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.type(
			canvas.getByLabelText("Personal API key"),
			"lin_api_revoked",
		);
		await userEvent.click(
			canvas.getByRole("button", { name: "Connect Linear" }),
		);
		await expect(
			await canvas.findByText(
				"Linear rejected this API key. Check that it has not been revoked.",
			),
		).toBeVisible();
	},
};

export const ConnectedOrganization: Story = {
	args: { scope: "org", connections: [WORK_ACCOUNT] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("maya@northwind.dev")).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Connect another account" }),
		).toBeNull();
	},
};

export const SeveralAccounts: Story = {
	args: { connections: [WORK_ACCOUNT, PERSONAL_ACCOUNT] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Reconnect required")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Reconnect" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Connect another account" }),
		).toBeVisible();
	},
};

export const SeveralAccountsNarrow: Story = {
	args: { connections: [WORK_ACCOUNT, PERSONAL_ACCOUNT] },
	globals: { viewport: { value: "mobile1", isRotated: false } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const range = document.createRange();
		range.selectNodeContents(canvas.getByText("Reconnect required"));
		const text = range.getBoundingClientRect();
		const button = canvas
			.getByRole("button", { name: "Reconnect" })
			.getBoundingClientRect();
		const overlaps =
			text.left < button.right &&
			button.left < text.right &&
			text.top < button.bottom &&
			button.top < text.bottom;
		await expect(overlaps).toBe(false);
		await expect(button.right).toBeLessThanOrEqual(
			canvasElement.getBoundingClientRect().right,
		);
	},
};

export const Renaming: Story = {
	args: { connections: [WORK_ACCOUNT, PERSONAL_ACCOUNT] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const [renameWork] = canvas.getAllByRole("button", { name: "Rename" });
		await userEvent.click(renameWork as HTMLElement);
		await expect(canvas.getByPlaceholderText("Account name")).toHaveValue(
			"maya@northwind.dev",
		);
		await expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled();
	},
};

export const AddingAccount: Story = {
	args: { connections: [WORK_ACCOUNT] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Connect another account" }),
		);
		await expect(
			canvas.getByRole("button", { name: "Connect Linear" }),
		).toBeVisible();
		await expect(canvas.queryByText("You control the access")).toBeNull();
	},
};
