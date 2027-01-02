import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { BINDINGS, chordCaption, type Keymap } from "../../../../bindings";

const ACTIONS: { bindingId: string; label: MessageDescriptor }[] = [
	{ bindingId: "NEW_GROUP", label: msg({ message: "Open Terminal" }) },
	{ bindingId: "NEW_CHAT", label: msg({ message: "Open Chat" }) },
	{ bindingId: "NEW_BROWSER", label: msg({ message: "Open Browser" }) },
	{ bindingId: "OPEN_DIFF_VIEWER", label: msg({ message: "Open Changes" }) },
	{ bindingId: "QUICK_OPEN", label: msg({ message: "Search Files" }) },
];

interface EmptyWorkspaceProps {
	keymap: Keymap;
}

export function EmptyWorkspace({ keymap }: EmptyWorkspaceProps) {
	const { t } = useLingui();

	return (
		<ul className="m-auto w-full max-w-72 space-y-1 px-3 pb-10">
			{ACTIONS.map(({ bindingId, label }) => {
				const binding = BINDINGS.find(({ id }) => id === bindingId);
				return (
					<li key={bindingId} className="flex justify-between gap-4">
						{t(label)}
						<span className="whitespace-nowrap text-brand-light">
							{binding && chordCaption(keymap, binding[keymap])}
						</span>
					</li>
				);
			})}
		</ul>
	);
}
