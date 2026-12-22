import { Plural, Trans } from "@lingui/react/macro";
import { LuBrain, LuPlug, LuSquareCheck, LuUsers, LuZap } from "react-icons/lu";
import type { InfoPage } from "../../types";
import { ToolCard } from "./components/ToolCard";

interface ToolCardsProps {
	/** Tasks not done yet. */
	openTasks: number;
	/** Automations that are on; null until they load. */
	activeTriggers: number | null;
	/** Plugins in use; null when the viewer may not see them. */
	plugins: number | null;
	people: number;
	devs: number;
	onOpen: (page: Exclude<InfoPage, "home">) => void;
}

/** The side panel's home: a card for each of its pages. */
export function ToolCards({
	openTasks,
	activeTriggers,
	plugins,
	people,
	devs,
	onOpen,
}: ToolCardsProps) {
	return (
		<div className="grid grid-cols-2 gap-2 px-4">
			<ToolCard
				icon={<LuSquareCheck className="size-[18px]" />}
				label={<Trans>Tasks</Trans>}
				detail={
					openTasks === 0 ? (
						<Trans>Nothing open</Trans>
					) : (
						<Plural value={openTasks} one="# open" other="# open" />
					)
				}
				onOpen={() => onOpen("tasks")}
			/>
			<ToolCard
				icon={<LuZap className="size-[18px]" />}
				label={<Trans>Triggers</Trans>}
				detail={
					activeTriggers === null ? undefined : activeTriggers === 0 ? (
						<Trans>None active</Trans>
					) : (
						<Plural value={activeTriggers} one="# active" other="# active" />
					)
				}
				onOpen={() => onOpen("triggers")}
			/>
			<ToolCard
				icon={<LuPlug className="size-[18px]" />}
				label={<Trans>Plugins</Trans>}
				detail={
					plugins === null ? undefined : plugins === 0 ? (
						<Trans>None yet</Trans>
					) : (
						<Plural value={plugins} one="# in use" other="# in use" />
					)
				}
				onOpen={() => onOpen("plugins")}
			/>
			<ToolCard
				icon={<LuBrain className="size-[18px]" />}
				label={<Trans>Memory</Trans>}
				detail={<Trans>What it keeps</Trans>}
				onOpen={() => onOpen("memory")}
			/>
			<ToolCard
				icon={<LuUsers className="size-[18px]" />}
				label={<Trans>People</Trans>}
				detail={
					<>
						<Plural value={people} one="# person" other="# people" />
						{devs > 0 && (
							<>
								{" · "}
								<Plural value={devs} one="# Dev" other="# Devs" />
							</>
						)}
					</>
				}
				onOpen={() => onOpen("people")}
			/>
		</div>
	);
}
