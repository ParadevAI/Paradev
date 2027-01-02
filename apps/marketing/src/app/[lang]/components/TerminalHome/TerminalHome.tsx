import { AgentsWindow } from "./components/AgentsWindow";
import { CommandsWindow } from "./components/CommandsWindow";
import { DaemonWindow } from "./components/DaemonWindow";
import { FaqWindow } from "./components/FaqWindow";
import { HostsWindow } from "./components/HostsWindow";
import { InstallWindow } from "./components/InstallWindow";
import { KeysWindow } from "./components/KeysWindow";
import { LoopWindow } from "./components/LoopWindow";
import { PeopleWindow } from "./components/PeopleWindow";
import { StatusLine } from "./components/StatusLine";
import { TrustedStrip } from "./components/TrustedStrip";
import "./TerminalHome.css";

export function TerminalHome() {
	return (
		<>
			<LoopWindow />
			<TrustedStrip />
			<CommandsWindow />
			<KeysWindow />
			<DaemonWindow />
			<HostsWindow />
			<AgentsWindow />
			<PeopleWindow />
			<FaqWindow />
			<InstallWindow />
			<StatusLine />
		</>
	);
}
