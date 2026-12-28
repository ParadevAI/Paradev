// With partial results disabled, a pause can end a segment before the final callback.
struct SpeechSegments {
	private var parts: [String] = []
	private var lastStart: Double?
	private let separateWithSpace: Bool

	init(languageCode: String?) {
		switch languageCode {
		case "zh", "yue", "ja": separateWithSpace = false
		default: separateWithSpace = true
		}
	}

	mutating func add(_ text: String, start: Double?, isFinal: Bool) -> String? {
		if !text.isEmpty {
			// After trailing silence, the final callback can replay the last audio segment.
			if let start, start == lastStart {
				parts.removeLast()
			}
			parts.append(text)
			lastStart = start
		}
		guard isFinal else { return nil }

		var transcript = ""
		for part in parts {
			if separateWithSpace, let last = transcript.last, let first = part.first,
				!last.isWhitespace, !first.isWhitespace {
				transcript.append(" ")
			}
			transcript.append(part)
		}
		return transcript
	}
}
