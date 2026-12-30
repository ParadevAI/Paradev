import { createContext, type ReactNode, useContext } from "react";
import { type LoadClock, LoadClockContext } from "../../../useLoadClock";
import type { ChatOpenProgress } from "../../utils/chatOpenTracker";

type Report = (progress: ChatOpenProgress) => void;

const ReportContext = createContext<Report>(() => {});

/** Gives the chat views the open's start and the function they report its progress to. */
export function ChatOpenProvider({
	clock,
	report,
	children,
}: {
	clock: LoadClock;
	report: Report;
	children: ReactNode;
}) {
	return (
		<LoadClockContext.Provider value={clock.at}>
			<ReportContext.Provider value={report}>{children}</ReportContext.Provider>
		</LoadClockContext.Provider>
	);
}

export function useChatOpenReport(): Report {
	return useContext(ReportContext);
}
