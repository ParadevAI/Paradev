import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { ProFeaturesDialog } from "@superset/ui/pro-features-dialog";
import { cn } from "@superset/ui/utils";
import { HiCheck, HiOutlineComputerDesktop } from "react-icons/hi2";
import {
	FORM_PICKER_MENU_CLASS,
	FormPickerTrigger,
} from "renderer/routes/_authenticated/components/FormPickerTrigger";
import { expect, fn, screen } from "storybook/test";
import { PickerChevron } from "../../../PickerChevron";
import { CloudDeviceOption } from "./CloudDeviceOption";

function Backdrop() {
	return <div className="fixed inset-0 bg-background" />;
}

function DeviceMenu({
	open,
	cloud = "locked",
}: {
	open: boolean;
	cloud?: "locked" | "unlocked" | "selected";
}) {
	return (
		<div className="fixed top-[420px] left-[1000px] flex h-7 w-[135px] items-center justify-end bg-background">
			<DropdownMenu modal={false} open={open}>
				<DropdownMenuTrigger asChild>
					<FormPickerTrigger>
						<HiOutlineComputerDesktop className="size-3.5 shrink-0" />
						<span className="truncate">
							{cloud === "selected" ? "Cloud" : "Local Device"}
						</span>
						<PickerChevron />
					</FormPickerTrigger>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="start"
					className={cn("w-72", FORM_PICKER_MENU_CLASS)}
				>
					<DropdownMenuItem>
						<HiOutlineComputerDesktop className="size-4" />
						<span className="flex-1">Local Device</span>
						{cloud !== "selected" && <HiCheck className="size-4" />}
					</DropdownMenuItem>
					<CloudDeviceOption
						locked={cloud === "locked"}
						onSelect={fn()}
						selected={cloud === "selected"}
					/>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}

const meta = {
	parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const E3PickerShowsCloud: Story = {
	render: () => (
		<>
			<Backdrop />
			<DeviceMenu open />
		</>
	),
};

/** A plan with cloud: no Pro badge. */
export const CloudIncluded: Story = {
	render: () => (
		<>
			<Backdrop />
			<DeviceMenu open cloud="unlocked" />
		</>
	),
};

export const CloudSelected: Story = {
	render: () => (
		<>
			<Backdrop />
			<DeviceMenu open cloud="selected" />
		</>
	),
};

export const E4UpgradeFromComposer: Story = {
	render: () => (
		<>
			<Backdrop />
			<DeviceMenu open={false} />
			<ProFeaturesDialog
				highlightedFeatureId="cloud-workspaces"
				onOpenChange={fn()}
				onSelectFeature={fn()}
				onUpgrade={fn()}
				open
				selectedFeatureId="cloud-workspaces"
			/>
		</>
	),
};

export const CheckingWorkspaceAccess: Story = {
	render: () => (
		<DropdownMenu modal={false} open>
			<DropdownMenuTrigger> This Mac </DropdownMenuTrigger>
			<DropdownMenuContent>
				<CloudDeviceOption
					workspace
					disabled
					locked={false}
					selected={false}
					onSelect={fn()}
				/>
			</DropdownMenuContent>
		</DropdownMenu>
	),
	play: async () => {
		await expect(
			await screen.findByRole("menuitem", { name: "Run in Cloud" }),
		).toHaveAttribute("aria-disabled", "true");
	},
};
