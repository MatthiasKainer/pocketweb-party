import Foundation
import FoundationModels

/// iOS 26+ reference component, not a complete iOS app.
/// Requires Apple Intelligence and Foundation Models availability.
struct AppleFoundationAdapter {
    static let protocolID = "pocketweb.edit.v1"

    func planFromTranscript(_ spokenText: String) async throws -> Data {
        guard case .available = SystemLanguageModel.default.availability else {
            throw VoiceError.modelUnavailable
        }
        guard !spokenText.isEmpty && spokenText.count <= 2500 else {
            throw VoiceError.invalidInput
        }
        let instructions = """
        You edit a small personal website. Produce a single JSON object only,
        no markdown fences. Schema: {"schema":"pocketweb.edit.v1",
        "site_title":"optional", "theme": {"background":"#RRGGBB",
        "foreground":"#RRGGBB", "accent":"#RRGGBB", "font":"serif"},
        "pages":[{"slug":"lowercase-slug","title":"text","paragraphs":["text"],
        "append_paragraphs":["new text"]}]}.
        Theme font must be serif, sans or mono. Pages use plain text, no HTML.
        Existing pages may be modified by append_paragraphs with just a slug.
        For color changes provide only the changed theme properties.
        Only change pages explicitly requested. No scripts, code or file paths.
        """
        let session = LanguageModelSession(instructions: instructions)
        let response = try await session.respond(to: "User dictation: \(spokenText)")
        guard let bytes = response.content.data(using: .utf8),
              let object = try JSONSerialization.jsonObject(with: bytes) as? [String: Any],
              object["schema"] as? String == Self.protocolID else {
            throw VoiceError.invalidModelOutput
        }
        return bytes
    }

    /// Rust runs as a localhost native service inside an eventual iOS container.
    /// The local editing secret must come from secure app storage, never a prompt.
    func applyToLocalPreview(plan: Data, localSecret: String) async throws {
        guard localSecret.count == 64 else { throw VoiceError.invalidInput }
        var request = URLRequest(url: URL(string: "http://127.0.0.1:8788/_pocketweb/draft")!)
        request.httpMethod = "POST"
        request.httpBody = plan
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(localSecret, forHTTPHeaderField: "x-pocketweb-token")
        let (_, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw VoiceError.previewRejected
        }
    }

    enum VoiceError: Error {
        case modelUnavailable, invalidInput, invalidModelOutput, previewRejected
    }
}
