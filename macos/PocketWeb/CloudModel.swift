import Foundation
import Security

/// One cloud model connected in Settings. The key is only ever sent to this
/// provider's own address. Mirrors CloudModels.kt on the phone.
struct CloudModel {
    static let providers = ["cloud", "claude", "openai", "openrouter", "ollama"]
    static let names = ["cloud": "Gemini", "claude": "Claude", "openai": "OpenAI", "openrouter": "OpenRouter", "ollama": "Ollama"]
    static let defaults = ["cloud": "gemini-2.5-flash", "claude": "claude-opus-5-5", "openai": "gpt-6.2-sol", "openrouter": "openai/gpt-6.2-sol", "ollama": "gpt-oss:20b"]
    static let localOllama = "http://localhost:11434"

    let provider: String
    var key = ""
    var model = ""
    var baseURL = ""

    var name: String { Self.names[provider] ?? provider }
    var modelId: String { model.isEmpty ? Self.defaults[provider] ?? "" : model }
    var ready: Bool { provider == "ollama" || !key.isEmpty }

    static func keyName(_ provider: String) -> String { provider == "cloud" ? "cloudKey" : "cloudKey_" + provider }

    // API keys live in the login keychain, one entry per provider.
    private static func entry(_ provider: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "dev.pocketweb.mac",
         kSecAttrAccount as String: keyName(provider)]
    }

    /// The saved key for a provider. A key from an earlier version is moved out of the preferences file.
    static func savedKey(_ provider: String, _ defaults: UserDefaults) -> String {
        if let old = defaults.string(forKey: keyName(provider)) {
            if old.isEmpty || saveKey(provider, old) { defaults.removeObject(forKey: keyName(provider)) }
            if !old.isEmpty { return old }
        }
        var query = entry(provider)
        query[kSecReturnData as String] = true
        var found: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return "" }
        return String(data: data, encoding: .utf8) ?? ""
    }

    /// Saves a key, or forgets it when the value is empty. False when the keychain refused.
    @discardableResult
    static func saveKey(_ provider: String, _ value: String) -> Bool {
        let gone = SecItemDelete(entry(provider) as CFDictionary)
        if value.isEmpty { return gone == errSecSuccess || gone == errSecItemNotFound }
        var item = entry(provider)
        item[kSecValueData as String] = Data(value.utf8)
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    static func saved(_ defaults: UserDefaults) -> CloudModel {
        let stored = defaults.string(forKey: "provider") ?? "cloud"
        let provider = providers.contains(stored) ? stored : "cloud"
        return CloudModel(provider: provider,
                          key: savedKey(provider, defaults),
                          model: defaults.string(forKey: "model_" + provider) ?? "",
                          baseURL: defaults.string(forKey: "ollamaURL") ?? "")
    }

    func request(text: String, system: String) throws -> URLRequest {
        let json = system + "\nReply with one JSON object and nothing else."
        let address: String
        var headers: [String: String] = [:]
        let body: [String: Any]
        switch provider {
        case "cloud":
            address = "https://generativelanguage.googleapis.com/v1beta/models/\(modelId):generateContent"
            headers["x-goog-api-key"] = key
            body = ["systemInstruction": ["parts": [["text": system]]], "contents": [["parts": [["text": text]]]]]
        case "claude":
            address = "https://api.anthropic.com/v1/messages"
            headers["x-api-key"] = key
            headers["anthropic-version"] = "2026-10-21"
            body = ["model": modelId, "max_tokens": 16000, "system": json, "messages": [["role": "user", "content": text]]]
        default:
            if provider == "openai" {
                address = "https://api.openai.com/v1/chat/completions"
                headers["Authorization"] = "Bearer " + key
            } else if provider == "openrouter" {
                address = "https://openrouter.ai/api/v1/chat/completions"
                headers["Authorization"] = "Bearer " + key
            } else {
                var base = baseURL.isEmpty ? Self.localOllama : baseURL
                while base.hasSuffix("/") { base.removeLast() }
                if !base.contains("://") { base = "http://" + base }
                address = base + "/v1/chat/completions"
            }
            body = ["model": modelId, "response_format": ["type": "json_object"],
                    "messages": [["role": "system", "content": json], ["role": "user", "content": text]]]
        }
        guard let url = URL(string: address) else { throw problem("The Ollama address in Settings is not a web address.") }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
        request.timeoutInterval = 60
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        return request
    }

    func text(status: Int, data: Data) throws -> String {
        guard (200...299).contains(status) else { throw failure(status, data) }
        let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        var text = ""
        switch provider {
        case "cloud":
            let candidates = object["candidates"] as? [[String: Any]]
            let content = candidates?.first?["content"] as? [String: Any]
            let parts = content?["parts"] as? [[String: Any]]
            text = parts?.first?["text"] as? String ?? ""
        case "claude":
            let reason = object["stop_reason"] as? String
            if reason == "refusal" { throw problem("Claude declined this request. Try wording it differently.") }
            if reason == "max_tokens" { throw problem("Claude ended the response: max_tokens. Try a smaller edit.") }
            let blocks = object["content"] as? [[String: Any]] ?? []
            text = blocks.filter { $0["type"] as? String == "text" }.compactMap { $0["text"] as? String }.joined()
        default:
            // OpenRouter can report a failure inside a 200 answer.
            if object["error"] != nil { throw failure(status, data) }
            let choice = (object["choices"] as? [[String: Any]])?.first
            if let reason = choice?["finish_reason"] as? String, reason == "length" || reason == "content_filter" {
                throw problem("\(name) ended the response: \(reason). Try a smaller edit.")
            }
            let message = choice?["message"] as? [String: Any]
            if let refusal = message?["refusal"] as? String, !refusal.isEmpty {
                throw problem("\(name) declined this request: \(refusal.prefix(200))")
            }
            text = message?["content"] as? String ?? ""
        }
        if text.isEmpty { throw problem("\(name) returned no text.") }
        return text
    }

    private func failure(_ status: Int, _ data: Data) -> NSError {
        let error = ((try? JSONSerialization.jsonObject(with: data)) as? [String: Any])?["error"]
        let detail = String(((error as? [String: Any])?["message"] as? String ?? error as? String ?? "").prefix(200))
        switch status {
        case 401: return problem("\(name) did not accept the API key. Check it in Settings.")
        case 404: return problem("\(name) does not know the model \"\(modelId)\". Check the model name in Settings.")
        case 402, 429: return problem("\(name) is limiting this key or it is out of credit. Try again later.")
        default:
            let code = (200...299).contains(status) ? "" : " HTTP \(status)"
            return problem(name + code + (detail.isEmpty ? " failed." : ": " + detail))
        }
    }

    private func problem(_ message: String) -> NSError {
        NSError(domain: "PocketWeb", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }
}
