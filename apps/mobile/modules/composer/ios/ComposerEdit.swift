import ExpoModulesCore

/// A sent message open in the composer, beside the draft and not in it.
/// Its strings are translated in React Native.
struct ComposerEdit: Record, Equatable {
  @Field var id: String = ""
  /// What the field starts with. Read once per `id`.
  @Field var text: String = ""
  @Field var title: String = ""
  @Field var note: String = ""
  @Field var cancelLabel: String = ""
  @Field var saveLabel: String = ""

  static func == (lhs: ComposerEdit, rhs: ComposerEdit) -> Bool {
    lhs.id == rhs.id && lhs.text == rhs.text && lhs.title == rhs.title
      && lhs.note == rhs.note && lhs.cancelLabel == rhs.cancelLabel
      && lhs.saveLabel == rhs.saveLabel
  }
}
