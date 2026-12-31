import Foundation

enum Engine {
    static func call(_ root: String, _ action: String, _ input: String = "{}") -> [String: Any] {
        let pointer: UnsafeMutablePointer<CChar>? = root.withCString { r in
            action.withCString { a in
                input.withCString { v in pocketweb_call(r, a, v) }
            }
        }
        guard let pointer else { return ["error": "Native engine unavailable"] }
        let text = String(cString: pointer)
        pocketweb_free(pointer)
        guard let data = text.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return ["error": "The site engine returned an unreadable answer"]
        }
        return object
    }

    static func json(_ value: Any) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: value),
              let text = String(data: data, encoding: .utf8) else { return "{}" }
        return text
    }
}
