import SwiftUI

/// Says that the composer holds a sent message, and leaves it.
struct ComposerEditBar: View {
  let edit: ComposerEdit
  let isSaving: Bool
  let onCancel: () -> Void

  var body: some View {
    HStack(alignment: .top, spacing: ComposerMetrics.rowSpacing) {
      VStack(alignment: .leading, spacing: 2) {
        Text(edit.title)
          .font(.subheadline.weight(.semibold))
        Text(edit.note)
          .font(.footnote)
          .foregroundStyle(.secondary)
      }
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityElement(children: .combine)

      Button(action: onCancel) {
        Image(systemName: "xmark")
          .font(.system(size: 15, weight: .semibold))
      }
      .buttonStyle(.composerControl)
      .disabled(isSaving)
      .opacity(isSaving ? ComposerMetrics.disabledOpacity : 1)
      .accessibilityLabel(edit.cancelLabel)
    }
    // The keyboard and the field need the room that larger text would take.
    .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    .padding(.leading, ComposerMetrics.textInset + ComposerMetrics.rowPadding)
    .padding(.trailing, ComposerMetrics.rowPadding)
    .padding(.bottom, ComposerMetrics.headerBottomGap)
  }
}
