import { Trans } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { DevPluginsSection } from "./components/DevPluginsSection";

interface ChatPluginsPageProps {
	/** The Devs shown whose plugins the viewer may see: the viewer's own. */
	devs: Dev[];
	/** Each section says whose plugins it lists. */
	named: boolean;
	onManage: (devId: string) => void;
}

/** What the viewer's Devs here may use, each with the way to change it. */
export function ChatPluginsPage({
	devs,
	named,
	onManage,
}: ChatPluginsPageProps) {
	if (devs.length === 0) {
		return (
			<p className="px-5 pt-6 text-center text-muted-foreground text-xs">
				<Trans>Only a Dev's owner can see and change its plugins.</Trans>
			</p>
		);
	}
	return (
		<div className="flex flex-col gap-6 px-4 pb-8">
			{devs.map((dev) => (
				<DevPluginsSection
					key={dev.id}
					agent={dev}
					isGroup={named}
					onManage={() => onManage(dev.id)}
				/>
			))}
		</div>
	);
}
