import type { Meta, StoryObj } from "@storybook/react-vite";
import { authClient } from "@superset/auth/client";
import {
	expect,
	mocked,
	spyOn,
	userEvent,
	waitFor,
	within,
} from "storybook/test";
import { ConsentForm } from "./ConsentForm";

const NORTHWIND = { id: "org_northwind", name: "Northwind Labs" };

function stubFetch(response: () => Promise<Response>) {
	return () => {
		spyOn(window, "fetch").mockImplementation(response);
	};
}

const meta = {
	title: "OAuth/Consent form",
	component: ConsentForm,
	args: {
		clientId: "claude-code",
		resources: [],
		scopes: ["openid", "profile", "email", "offline_access"],
		userName: "Maya Chen",
		organizations: [NORTHWIND],
		defaultOrganizationId: NORTHWIND.id,
		redirect: { host: "localhost", isLocal: true },
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-screen items-center justify-center p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ConsentForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneOrganization: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Authorize Claude Code" }),
		).toBeVisible();
		await expect(canvas.getByText("an app on this computer")).toBeVisible();
		await expect(canvas.getByText("Northwind Labs")).toBeVisible();
		await expect(canvas.getByText("Access your email address")).toBeVisible();
	},
};

export const ParadevCli: Story = {
	args: { clientId: "superset-cli", clientName: "Superset CLI" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Authorize Paradev CLI" }),
		).toBeVisible();
		await expect(canvas.queryByText(/Superset/)).toBeNull();
	},
};

export const MultipleResources: Story = {
	args: {
		resources: [
			"https://api.paradev.com/mcp",
			"https://admin.paradev.com/api/mcp",
		],
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		for (const resource of args.resources) {
			await expect(canvas.getByText(resource)).toBeVisible();
		}
	},
};

export const SeveralOrganizations: Story = {
	args: {
		organizations: [
			NORTHWIND,
			{ id: "org_acme", name: "Acme Robotics" },
			{ id: "org_contoso", name: "Contoso Platform Team" },
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("combobox", { name: "Select organization" }),
		).toHaveTextContent("Northwind Labs");
	},
};

export const OrganizationMenuOpen: Story = {
	args: SeveralOrganizations.args,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("combobox", {
				name: "Select organization",
			}),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("listbox")).toBeVisible(),
		);
		await expect(
			within(document.body).getByRole("option", { name: "Acme Robotics" }),
		).toBeVisible();
	},
};

export const ExternalApplication: Story = {
	args: {
		clientId: "c7a1f3e9b2d84f6a9e0c1b2a3d4e5f60",
		scopes: ["openid", "workspaces:read"],
		redirect: { host: "agents.northwind-tools.example", isLocal: false },
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Authorize External Application" }),
		).toBeVisible();
		await expect(
			canvas.getByText("agents.northwind-tools.example"),
		).toBeVisible();
		await expect(canvas.getByText("workspaces:read")).toBeVisible();
	},
};

export const ExternalApplicationNarrow: Story = {
	args: {
		clientId: "c7a1f3e9b2d84f6a9e0c1b2a3d4e5f60",
		scopes: ["openid", "workspaces:read"],
		redirect: { host: "agents.northwind-tools.example", isLocal: false },
	},
	globals: { viewport: { value: "mobile1", isRotated: false } },
	play: async ({ canvasElement }) => {
		const host = within(canvasElement).getByText(
			"agents.northwind-tools.example",
		);
		const sentence = host.closest("p");
		await expect(host.getBoundingClientRect().right).toBeLessThanOrEqual(
			sentence?.getBoundingClientRect().right ?? 0,
		);
	},
};

export const Authorizing: Story = {
	beforeEach: stubFetch(() => new Promise(() => {})),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Authorize" }));
		await expect(
			await canvas.findByRole("button", { name: "Authorizing..." }),
		).toBeDisabled();
		await expect(canvas.getByRole("button", { name: "Deny" })).toBeDisabled();
	},
};

export const AuthorizeFailed: Story = {
	beforeEach: stubFetch(async () => new Response(null, { status: 500 })),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const authorize = canvas.getByRole("button", { name: "Authorize" });
		const top = authorize.getBoundingClientRect().top;
		await userEvent.click(authorize);
		await waitFor(() =>
			expect(canvas.getByRole("alert")).toHaveTextContent(
				"Failed to set organization",
			),
		);
		await expect(
			canvas.getByRole("button", { name: "Authorize" }).getBoundingClientRect()
				.top,
		).toBe(top);
	},
};

export const RedirectHandledByAuthClient: Story = {
	beforeEach: () => {
		mocked(authClient.oauth2.consent).mockResolvedValueOnce({
			data: { redirect: true, url: "#second-navigation" },
			error: null,
		});
	},
	play: async ({ canvasElement }) => {
		const initialUrl = window.location.href;
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Deny" }),
		);
		await expect(authClient.oauth2.consent).toHaveBeenCalledTimes(1);
		await expect(window.location.href).toBe(initialUrl);
	},
};
