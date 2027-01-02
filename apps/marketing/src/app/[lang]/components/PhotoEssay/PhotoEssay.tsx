import { AgentList } from "./components/AgentList";
import { ApprovalPhoto } from "./components/ApprovalPhoto";
import { AutomationsPhoto } from "./components/AutomationsPhoto";
import { ClientLogos } from "./components/ClientLogos";
import { Facts } from "./components/Facts";
import { Letters } from "./components/Letters";
import { LineCommentPhoto } from "./components/LineCommentPhoto";
import { Opening } from "./components/Opening";
import { PageThreadPhoto } from "./components/PageThreadPhoto";
import { PhonePhoto } from "./components/PhonePhoto";
import { PullQuote } from "./components/PullQuote";
import { Questions } from "./components/Questions";
import { ReplyPhoto } from "./components/ReplyPhoto";
import { WindowPhoto } from "./components/WindowPhoto";

export function PhotoEssay() {
	return (
		<>
			<Opening />
			<WindowPhoto />
			<LineCommentPhoto />
			<ReplyPhoto />
			<ApprovalPhoto />
			<PhonePhoto />
			<PullQuote />
			<Letters />
			<ClientLogos />
			<PageThreadPhoto />
			<AutomationsPhoto />
			<AgentList />
			<Facts />
			<Questions />
		</>
	);
}
