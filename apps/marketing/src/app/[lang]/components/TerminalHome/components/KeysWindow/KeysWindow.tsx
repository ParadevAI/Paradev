import { Trans } from "@lingui/react/macro";
import { Window } from "../Window";
import { KeyboardDemo } from "./components/KeyboardDemo";

export function KeysWindow() {
	return (
		<Window
			id="keys"
			heading={<Trans>Drive it from the keyboard.</Trans>}
			lead={
				<Trans>
					These are the default shortcuts of the desktop app. You can change or
					turn off any of them.
				</Trans>
			}
		>
			<KeyboardDemo />
		</Window>
	);
}
