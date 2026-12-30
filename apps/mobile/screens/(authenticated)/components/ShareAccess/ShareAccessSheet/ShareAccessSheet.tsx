import { useLingui } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { HeaderToolbar } from "@/lib/navigation";
import {
	ShareAccessContent,
	type ShareAccessContentProps,
} from "./components/ShareAccessContent";

export function ShareAccessSheet(props: ShareAccessContentProps) {
	const { t } = useLingui();
	const router = useRouter();

	return (
		<>
			<HeaderToolbar placement="right">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Done" })}
					icon="confirm"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ShareAccessContent {...props} />
		</>
	);
}
