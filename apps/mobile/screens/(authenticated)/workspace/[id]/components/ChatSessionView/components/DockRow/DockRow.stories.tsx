import type { Meta, StoryObj } from "@storybook/react-native";
import { Activity, FileDiff, FileText, ListEnd } from "lucide-react-native";
import { action } from "storybook/actions";
import { PULL_REQUEST_STATUS } from "../../../../utils/pullRequest";
import { Diffstat } from "../../../Diffstat";
import { DockChip } from "../DockChip";
import { DockRow } from "./DockRow";

const queued = (
	<DockChip
		count={2}
		icon={ListEnd}
		key="queued"
		label="Queued"
		onPress={action("queued")}
	/>
);
const pullRequest = (
	<DockChip
		icon={PULL_REQUEST_STATUS.open.icon}
		iconClassName={PULL_REQUEST_STATUS.open.ink}
		key="pull-request"
		label="1 PR"
		onPress={action("pull request")}
	>
		<Diffstat additions={128} deletions={37} className="text-[15px]" />
	</DockChip>
);
const pages = (
	<DockChip
		icon={FileText}
		key="pages"
		label="3 pages"
		onPress={action("pages")}
	/>
);

const running = (
	<DockChip
		count={2}
		icon={Activity}
		iconClassName="text-amber-500"
		key="running"
		label="Running"
		onPress={action("running")}
	/>
);
const liveChanges = (
	<DockChip
		icon={FileDiff}
		key="live-changes"
		label="2 files changed"
		onPress={action("live changes")}
	>
		<Diffstat additions={5} deletions={0} className="text-[15px]" />
	</DockChip>
);

const meta = {
	title: "workspace/DockRow",
	component: DockRow,
	parameters: { fullBleed: true },
	args: { children: [pullRequest, pages] },
} satisfies Meta<typeof DockRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const PullRequestAndPages: Story = {};

export const QueuedFirst: Story = {
	args: { children: [queued, pullRequest] },
};

export const Overflowing: Story = {
	args: { children: [queued, pullRequest, pages] },
};

export const RunningTurn: Story = {
	args: { children: [queued, running, liveChanges, pullRequest, pages] },
};
