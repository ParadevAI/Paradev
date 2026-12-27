// With partial results disabled, a pause can end a segment before the final callback.
struct SpeechSegments {
	private var transcript = ""
	private let separateWithSpace: Bool

	init(languageCode: String?) {
		switch languageCode {
		case "zh", "yue", "ja": separateWithSpace = false
		default: separateWithSpace = true
		}
	}

	mutating func add(_ text: String, isFinal: Bool) -> String? {
		if separateWithSpace, let last = transcript.last, let first = text.first,
			!last.isWhitespace, !first.isWhitespace {
			transcript.append(" ")
		}
		transcript.append(text)
		return isFinal ? transcript : nil
	}
}
