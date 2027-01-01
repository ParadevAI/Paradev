import { Trans, useLingui } from "@lingui/react/macro";
import { formatAge, formatNumber } from "@superset/i18n/format";
import { Bot, SquareTerminal } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import type { RunningTask } from "../../../utils/runningTasks";

export function RunningTasks({
	tasks,
	now,
	onStop,
}: {
	tasks: RunningTask[];
	now: number;
	onStop?: (taskId: string) => Promise<void>;
}) {
	const { t } = useLingui();
	const [stopping, setStopping] = useState<ReadonlySet<string>>(new Set());

	const stop = (taskId: string, stopTask: NonNullable<typeof onStop>) => {
		setStopping((ids) => new Set(ids).add(taskId));
		void stopTask(taskId).finally(() =>
			setStopping((ids) => {
				const next = new Set(ids);
				next.delete(taskId);
				return next;
			}),
		);
	};

	return (
		<View className="gap-1">
			{tasks.map((task) => {
				const subagent = task.kind === "subagent";
				const name =
					task.name ||
					(subagent ? t({ message: "Subagent" }) : t({ message: "Terminal" }));
				const pending = stopping.has(task.id);
				return (
					<View
						className={cn(
							"flex-row flex-wrap items-center gap-3 py-2.5",
							pending && "opacity-50",
						)}
						key={task.id}
					>
						<Icon
							as={subagent ? Bot : SquareTerminal}
							className={cn(
								"size-[18px]",
								subagent ? "text-sky-500" : "text-amber-500",
							)}
						/>
						<View className="min-w-36 flex-1">
							<View className="flex-row items-center gap-1.5">
								<Text
									className={cn(
										"text-foreground min-w-0 shrink text-[15px]",
										!subagent && "font-mono",
									)}
									numberOfLines={1}
								>
									{name}
								</Text>
								{task.nested > 0 ? (
									<Text className="text-muted-foreground text-[13px]">
										+{formatNumber(task.nested)}
									</Text>
								) : null}
							</View>
							{task.detail ? (
								<Text
									className="text-muted-foreground text-[13px]"
									numberOfLines={1}
								>
									{task.detail}
								</Text>
							) : null}
						</View>
						<Text className="text-muted-foreground text-[13px]">
							{formatAge(task.startedAtMs, now)}
						</Text>
						{task.canStop && onStop ? (
							<Pressable
								accessibilityLabel={t({ message: `Stop ${name}` })}
								accessibilityRole="button"
								accessibilityState={{ disabled: pending }}
								className="ml-auto rounded-full bg-white/10 px-3 py-1.5 active:opacity-70"
								disabled={pending}
								hitSlop={6}
								onPress={() => stop(task.id, onStop)}
							>
								<Text className="text-foreground text-[13px] font-medium">
									<Trans>Stop</Trans>
								</Text>
							</Pressable>
						) : null}
					</View>
				);
			})}
		</View>
	);
}
