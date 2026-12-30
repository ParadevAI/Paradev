import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Text } from "@/components/ui/text";
import type { PullRequestCheck } from "../../../../../../utils/pullRequest";
import { CheckRow } from "../../../CheckRow";
import {
	type ChecksFilterValue,
	checksFilterState,
} from "../../utils/checksFilter";
import { ChecksFilter } from "../ChecksFilter";

export function ChecksList({
	checks,
	onOpenCheck,
}: {
	checks: PullRequestCheck[];
	onOpenCheck?: (check: PullRequestCheck) => void;
}) {
	const [filter, setFilter] = useState<ChecksFilterValue>("all");
	const { options, groups, filter: active } = checksFilterState(checks, filter);

	return (
		<ScrollView
			className="bg-background flex-1"
			contentContainerClassName="gap-6 pb-10 pt-2"
			contentInsetAdjustmentBehavior="automatic"
		>
			<ChecksFilter onChange={setFilter} options={options} value={active} />
			{groups.map((group) => (
				<View className="gap-3 px-4" key={group.filter}>
					<Text className="text-muted-foreground text-[15px]">
						{group.title}{" "}
						<Text className="text-muted-foreground/60 text-[15px]">
							{group.members.length}
						</Text>
					</Text>
					{group.members.map((check) => (
						<CheckRow
							check={check}
							key={check.name}
							onPress={onOpenCheck ? () => onOpenCheck(check) : undefined}
						/>
					))}
				</View>
			))}
		</ScrollView>
	);
}
