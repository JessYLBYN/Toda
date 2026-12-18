import AppKit
import UserNotifications

// A bundled, signed helper gives Notification Center a stable identity and icon.
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let center = UNUserNotificationCenter.current()
let mode = CommandLine.arguments.dropFirst().first
func finish(_ result: String) {
    print(result)
    fflush(stdout)
    exit(0)
}
let lang = Locale.preferredLanguages.first?.lowercased() ?? "en"
let titles = ["en":"New Message", "ja":"新着メッセージ", "ko":"새 메시지",
              "fr":"Nouveau message", "de":"Neue Nachricht", "es":"Nuevo mensaje",
              "it":"Nuovo messaggio", "pt":"Nova mensagem"]
let title = lang.hasPrefix("zh") ? (lang.contains("hant") || lang.contains("tw") || lang.contains("hk") ? "新訊息" : "新消息") :
    (titles[String(lang.prefix(2))] ?? "New Message")
if mode == "enable" {
    center.requestAuthorization(options: [.alert]) { allowed, error in
        finish(error != nil ? "error" : allowed ? "authorized" : "denied")
    }
} else {
    let bytes = FileHandle.standardInput.readDataToEndOfFile()
    center.getNotificationSettings { settings in
        guard settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional else {
            finish(settings.authorizationStatus == .denied ? "denied" : "notDetermined")
            return
        }
        guard mode == "deliver", let text = String(data: bytes, encoding: .utf8), !text.isEmpty else {
            finish("authorized")
            return
        }
        let content = UNMutableNotificationContent()
        content.title = title
        let line = text.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
        // Use a conservative pixel budget; macOS controls the final banner layout.
        var body = ""
        for c in line {
            let next = body + String(c)
            if ((next + "…") as NSString).size(withAttributes: [.font:NSFont.systemFont(ofSize: 14)]).width > 248 {
                body += "…"
                break
            }
            body = next
        }
        content.body = body
        center.add(UNNotificationRequest(identifier:UUID().uuidString, content:content, trigger:nil)) { error in
            finish(error == nil ? "delivered" : "error")
        }
    }
}
app.run()
