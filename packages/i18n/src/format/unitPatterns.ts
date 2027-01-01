import type { SupportedLocale } from "../locales";

export type AgeUnit = "second" | "minute" | "hour" | "day" | "week" | "year";

type UnitPattern =
	| string
	| (Partial<Record<Intl.LDMLPluralRule, string>> & { other: string });

// Intl's narrow unit forms. Hermes on iOS changes the unit ("60 sec" for one
// minute), so a unit cannot go through Intl.NumberFormat there.
export const UNIT_PATTERNS: Record<
	SupportedLocale,
	Record<AgeUnit, UnitPattern>
> = {
	en: {
		second: "#s",
		minute: "#m",
		hour: "#h",
		day: "#d",
		week: "#w",
		year: "#y",
	},
	ja: {
		second: "# 秒",
		minute: "# 分",
		hour: "# 時間",
		day: "# 日",
		week: "# 週間",
		year: "# 年",
	},
	"zh-CN": {
		second: "#秒",
		minute: "#分钟",
		hour: "#小时",
		day: "#天",
		week: "#周",
		year: "#年",
	},
	fr: {
		second: "#s",
		minute: "#min",
		hour: "#h",
		day: "#j",
		week: "#sem.",
		year: "#a",
	},
	ko: {
		second: "#초",
		minute: "#분",
		hour: "#시간",
		day: "#일",
		week: "#주",
		year: "#년",
	},
	"zh-TW": {
		second: "# 秒",
		minute: "# 分鐘",
		hour: "# 小時",
		day: "# 天",
		week: "# 週",
		year: "# 年",
	},
	es: {
		second: "#s",
		minute: "#min",
		hour: "#h",
		day: "#d",
		week: "#sem",
		year: "#a",
	},
	de: {
		second: "# Sek.",
		minute: "# Min.",
		hour: "#h",
		day: "# T",
		week: "# W",
		year: "# J",
	},
	"pt-BR": {
		second: "# s",
		minute: "# min",
		hour: "# h",
		day: { one: "# dia", other: "# dias" },
		week: "# sem.",
		year: { one: "# ano", other: "# anos" },
	},
	it: {
		second: "#s",
		minute: "#min",
		hour: "#h",
		day: { one: "#g", other: "#gg" },
		week: "#sett.",
		year: { one: "#anno", other: "#anni" },
	},
	ru: {
		second: "# с",
		minute: "# мин",
		hour: "# ч",
		day: "# д.",
		week: "# н.",
		year: { one: "# г.", few: "# г.", other: "# л." },
	},
	tr: {
		second: "#sn",
		minute: "#d",
		hour: { one: "# sa", other: "#s" },
		day: "#g",
		week: "#h",
		year: "#y",
	},
	pl: {
		second: "# s",
		minute: "# min",
		hour: "# h",
		day: "# d.",
		week: "# t.",
		year: { one: "# r.", other: "# l." },
	},
	nl: {
		second: "# s",
		minute: "# m",
		hour: "# u",
		day: "# d",
		week: "# w",
		year: "# jr",
	},
	id: {
		second: "# dtk",
		minute: "# mnt",
		hour: "# j",
		day: "# hr",
		week: "# mgg",
		year: "# thn",
	},
	cs: {
		second: "# s",
		minute: "# m",
		hour: "# h",
		day: "# d.",
		week: "# t.",
		year: { one: "# r.", few: "# r.", other: "# l." },
	},
	vi: {
		second: "# giây",
		minute: "# phút",
		hour: "# giờ",
		day: "# ngày",
		week: "# tuần",
		year: "# năm",
	},
	uk: {
		second: "#с",
		minute: "#х",
		hour: "#г",
		day: "#д",
		week: "#т",
		year: "#р",
	},
};
