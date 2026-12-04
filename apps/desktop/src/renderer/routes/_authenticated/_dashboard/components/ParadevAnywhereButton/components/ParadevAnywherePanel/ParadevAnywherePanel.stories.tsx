import type { Meta, StoryObj } from "@storybook/react-vite";
import { ProFeaturesDialog } from "@superset/ui/pro-features-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { fn } from "storybook/test";
import { CliScene } from "./components/CliScene";
import { CloudScene } from "./components/CloudScene";
import { MobileScene } from "./components/MobileScene";
import { RemoteScene } from "./components/RemoteScene";
import { SurfaceTile } from "./components/SurfaceTile";

const SURFACES: {
	id: string;
	title: string;
	caption: string;
	scene: ReactNode;
}[] = [
	{
		id: "mobile",
		title: "Mobile",
		caption: "Agents in your pocket",
		scene: <MobileScene />,
	},
	{
		id: "cloud",
		title: "Cloud",
		caption: "Runs while you sleep",
		scene: <CloudScene />,
	},
	{
		id: "cli",
		title: "CLI",
		caption: "See what it can do",
		scene: <CliScene />,
	},
	{
		id: "self-hosted",
		title: "Self-hosted",
		caption: "Run on any machine",
		scene: <RemoteScene />,
	},
];

function Backdrop() {
	return <div className="fixed inset-0 bg-background" />;
}

function PanelPopover() {
	return (
		<div className="@container fixed bottom-6 left-14 z-40 w-[332px] rounded-xl border border-border bg-popover p-3.5 text-popover-foreground shadow-lg">
			<div className="flex flex-col gap-3">
				<div className="flex items-center justify-between pl-0.5">
					<h2 className="text-sm font-medium text-foreground">
						Use Paradev anywhere
					</h2>
					<span className="flex size-6 items-center justify-center text-muted-foreground">
						<X className="size-3.5" strokeWidth={1.75} />
					</span>
				</div>
				<div className="grid grid-cols-1 gap-2 @[280px]:grid-cols-2">
					{SURFACES.map((surface) => (
						<div
							className={
								surface.id === "cloud"
									? "grid rounded-lg ring-2 ring-sky-500/60 ring-offset-2 ring-offset-popover"
									: "grid"
							}
							key={surface.id}
						>
							<SurfaceTile
								caption={surface.caption}
								onClick={fn()}
								title={surface.title}
							>
								{surface.scene}
							</SurfaceTile>
						</div>
					))}
				</div>
				<span className="self-start px-0.5 text-xs text-muted-foreground">
					Hide from sidebar
				</span>
			</div>
		</div>
	);
}

const meta = {
	title: "Cloud upgrade/Paradev anywhere panel",
	parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const E1PanelCloudTile: Story = {
	render: () => (
		<>
			<Backdrop />
			<PanelPopover />
		</>
	),
};

export const E2UpgradeFromPanel: Story = {
	render: () => (
		<>
			<Backdrop />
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
