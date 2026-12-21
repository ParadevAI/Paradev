import { Trans, useLingui } from "@lingui/react/macro";
import type { Dev, DevScope } from "@superset/chats-core";
import { cn } from "@superset/ui/utils";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";

interface DevScopePickerProps {
	devs: Dev[];
	scope: DevScope;
	onChange: (scope: DevScope) => void;
}

const chip = (active: boolean) =>
	cn(
		"inline-flex h-7 min-w-0 items-center gap-1.5 rounded-lg px-2 text-[13px] transition-colors",
		active
			? "bg-fill-selected text-foreground"
			: "text-muted-foreground hover:bg-fill-hover hover:text-foreground",
	);

/** Whose tasks, plugins and memory the side panel shows: one Dev's, or All. */
export function DevScopePicker({ devs, scope, onChange }: DevScopePickerProps) {
	const { t } = useLingui();
	return (
		<fieldset
			aria-label={t({ message: "Whose to show" })}
			className="m-0 flex min-w-0 max-w-full flex-wrap justify-center gap-1 border-0 px-3 py-0"
		>
			{devs.map((dev) => (
				<button
					key={dev.id}
					type="button"
					aria-pressed={scope === dev.id}
					className={chip(scope === dev.id)}
					onClick={() => onChange(dev.id)}
				>
					<DevFace devId={dev.id} size={16} className="shrink-0" />
					<span className="truncate">{dev.name}</span>
				</button>
			))}
			<button
				type="button"
				aria-pressed={scope === null}
				className={chip(scope === null)}
				onClick={() => onChange(null)}
			>
				<Trans context="every Dev in the chat">All</Trans>
			</button>
		</fieldset>
	);
}
