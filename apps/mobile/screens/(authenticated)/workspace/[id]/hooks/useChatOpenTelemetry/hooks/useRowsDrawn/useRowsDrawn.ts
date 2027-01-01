import { useCallback } from "react";
import { useRowsDrawnLog } from "../../../useChatTimingLog";
import { useChatOpenReport } from "../../components/ChatOpenProvider";

/** The handler for a chat list's first load, for the open's event and the development log. */
export function useRowsDrawn(view: string, rows: number): () => void {
	const log = useRowsDrawnLog(view, rows);
	const report = useChatOpenReport();
	return useCallback(() => {
		log();
		report({ rowsDrawn: true });
	}, [log, report]);
}
