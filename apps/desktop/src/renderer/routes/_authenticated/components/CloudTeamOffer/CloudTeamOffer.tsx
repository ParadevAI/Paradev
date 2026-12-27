import { TeamComparison } from "./components/TeamComparison";
import { useCloudTeamOffer } from "./hooks/useCloudTeamOffer";

interface CloudTeamOfferProps {
	usedEnvironments: number;
	onCompare: () => void;
}

export function CloudTeamOffer(props: CloudTeamOfferProps) {
	const offer = useCloudTeamOffer(props);
	return offer && <TeamComparison {...offer} />;
}
