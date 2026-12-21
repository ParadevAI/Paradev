import Foundation
import UserNotifications

let center = UNUserNotificationCenter.current()
let done = DispatchSemaphore(value: 0)

func name(_ status: UNAuthorizationStatus) -> String {
  switch status {
  case .authorized, .provisional: return "authorized"
  case .denied: return "denied"
  default: return "notDetermined"
  }
}

func printSettings() {
  center.getNotificationSettings { settings in
    let result: [String: Any] = [
      "authorization": name(settings.authorizationStatus),
      "sound": settings.soundSetting == .enabled,
    ]
    let json = try! JSONSerialization.data(withJSONObject: result, options: [.sortedKeys])
    print(String(data: json, encoding: .utf8)!)
    done.signal()
  }
}

if CommandLine.arguments.dropFirst().first == "request" {
  center.requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in printSettings() }
} else {
  printSettings()
}
_ = done.wait(timeout: .now() + 120)
