import SwiftUI
import UIKit

/// posthog-ios masks, in session replay, every view whose accessibility
/// identifier holds this token, at the frame the view has when it captures.
private let replayMaskToken = "ph-no-capture"

private struct ReplayMaskMarker: UIViewRepresentable {
  let isEnabled: Bool

  func makeUIView(context _: Context) -> UIView {
    let view = UIView(frame: .zero)
    view.backgroundColor = .clear
    view.isUserInteractionEnabled = false
    view.isAccessibilityElement = false
    view.accessibilityElementsHidden = true
    return view
  }

  func updateUIView(_ view: UIView, context _: Context) {
    view.accessibilityIdentifier = isEnabled ? replayMaskToken : nil
  }
}

extension View {
  func sessionReplayMask(_ isEnabled: Bool = true) -> some View {
    overlay(ReplayMaskMarker(isEnabled: isEnabled).allowsHitTesting(false))
  }
}
