import Foundation
import Security
import LocalAuthentication

// Local to the logged-in user. Use an app-specific item and never request
// an unlock dialog during menu bar startup or while running surface tests.
enum SummaryKey {
    // Locally signed previews have no stable signing identity. Keep their
    // Keychain entries separate rather than requesting access to another
    // build's item. Developer ID builds retain the original account.
    private static let account: String? = {
        var code: SecCode?
        var binary: SecStaticCode?
        var metadata: CFDictionary?
        guard SecCodeCopySelf([], &code) == errSecSuccess, let code,
              SecCodeCopyStaticCode(code, [], &binary) == errSecSuccess, let binary,
              SecCodeCopySigningInformation(binary, SecCSFlags(rawValue: kSecCSSigningInformation),
                                            &metadata) == errSecSuccess,
              let info = metadata as? [String: Any] else { return nil }
        if info[kSecCodeInfoTeamIdentifier as String] is String { return "inference" }
        guard let identity = info[kSecCodeInfoUnique as String] as? Data, !identity.isEmpty
        else { return nil }
        return "preview-" + identity.map { String(format: "%02x", $0) }.joined()
    }()
    private static let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "local.toda.desktop.progress.kaon",
        kSecAttrAccount as String: account ?? ""
    ]
    private static func valid(_ data: Data) -> Bool {
        guard (24...264).contains(data.count), let value = String(data: data, encoding: .ascii)
        else { return false }
        return value.range(of: #"\Ask-kaon-[A-Za-z0-9_-]{16,256}\z"#, options: .regularExpression) != nil
    }
    static func read() -> Data? {
        guard account != nil else { return nil }
        var query = item
        query[kSecReturnData as String] = true
        let context = LAContext()
        context.interactionNotAllowed = true
        query[kSecUseAuthenticationContext as String] = context
        var found: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess,
              let value = found as? Data, valid(value) else { return nil }
        return value
    }

    // Provision through a pipe only. No secret in argv, terminal echo, web
    // content, defaults, app resources or a shared environment variable.
    static func configure(_ option: String) -> Int32? {
        if option == "--check-summary-key" { return read() == nil ? 1 : 0 }
        guard option == "--store-summary-key" || option == "--replace-summary-key" else { return nil }
        guard isatty(STDIN_FILENO) == 0 else { return 2 }
        var value = FileHandle.standardInput.readData(ofLength: 266)
        if value.last == 10 { value.removeLast() }
        guard valid(value), let account else { return 2 }
        var attributes = item
        attributes[kSecAttrLabel as String] = account == "inference"
            ? "Toda · Kaon progress summaries"
            : "Toda · Kaon progress summaries (preview " + account.suffix(8) + ")"
        attributes[kSecValueData as String] = value
        let status = SecItemAdd(attributes as CFDictionary, nil)
        if status == errSecDuplicateItem {
            if read() == value { return 0 }
            guard option == "--replace-summary-key" else { return 3 }
            let update = [kSecValueData as String: value] as CFDictionary
            guard SecItemUpdate(item as CFDictionary, update) == errSecSuccess else { return 4 }
        } else if status != errSecSuccess { return 4 }
        return read() == value ? 0 : 5
    }
}
