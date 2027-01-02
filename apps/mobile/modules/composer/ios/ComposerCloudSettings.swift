import ExpoModulesCore
import SwiftUI

/// The one control pinned to the end of the header row. What it opens stays in
/// React Native; the composer draws it and reports the press.
struct ComposerCloudSettings: Record, Equatable {
  /// Marks the icon with a dot.
  @Field var changed: Bool = false

  /// Accessibility label, translated in React Native.
  @Field var label: String = ""

  static func == (lhs: ComposerCloudSettings, rhs: ComposerCloudSettings) -> Bool {
    lhs.changed == rhs.changed && lhs.label == rhs.label
  }
}

struct ComposerCloudSettingsButton: View {
  let settings: ComposerCloudSettings
  let onPress: () -> Void

  var body: some View {
    Button(action: onPress) {
      icon
        .frame(width: ComposerMetrics.touchTarget, height: ComposerMetrics.touchTarget)
        .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityLabel(settings.label)
  }

  // SF Symbols has no cloud with a gear, so the gear is cut into the cloud.
  private var icon: some View {
    Image(systemName: "cloud")
      .font(.system(size: 18, weight: .medium))
      .overlay(alignment: .bottomTrailing) {
        ZStack {
          Circle()
            .fill(.black)
            .frame(width: 14, height: 14)
            .blendMode(.destinationOut)
          Image(systemName: "gearshape.fill")
            .font(.system(size: 10, weight: .semibold))
        }
        .offset(x: 4, y: 4)
      }
      .compositingGroup()
      .foregroundStyle(.secondary)
      .overlay(alignment: .topTrailing) {
        if settings.changed {
          Circle()
            // On glass a shape filled with .primary is drawn as a faint tint.
            .fill(.white)
            .frame(width: 7, height: 7)
            .offset(x: 4, y: -3)
        }
      }
  }
}
