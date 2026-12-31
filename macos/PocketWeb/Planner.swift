import Foundation

/// Builds and edits a site without Gemini Nano. A cloud model connected in
/// Settings is used the way the phone uses one when Nano is missing. Color and length requests are
/// applied directly so the preview changes immediately.
enum Planner {
    static func build(prompt: String, model: CloudModel, starter: [String: Any]? = nil) -> Result<[String: Any], Error> {
        if model.ready, var remote = try? cloudSite(prompt: prompt, model: model, starter: starter) {
            if let starter {
                remote["theme"] = starter["theme"]
                var design = starter["design"] as? [String: Any] ?? [:]
                if let custom = remote["design"] as? [String: Any] {
                    for (key, value) in custom where key != "layout" { design[key] = value }
                }
                remote["design"] = design
            }
            return .success(remote)
        }
        return .success(starter ?? offlineSite(prompt))
    }

    static func update(prompt: String, plan: [String: Any], model: CloudModel) -> Result<[String: Any], Error> {
        let text = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        if let patched = appearance(text, plan: plan) { return .success(patched) }
        if text.lowercased().hasPrefix("rewrite this text") {
            return .success(rewrite(text, plan: plan))
        }
        if text.lowercased().contains("shorter") {
            return .success(shorten(plan))
        }
        if text.lowercased().contains("blog") {
            return .success(addPage(plan, title: "Notes", slug: "notes", intro: "A short page for new writing."))
        }
        if model.ready, let remote = try? cloudEdit(prompt: text, plan: plan, model: model) {
            return .success(remote)
        }
        return .success(addSection(plan, title: titleFrom(text), text: text))
    }

    static func rewriteBlock(text: String, instruction: String, limit: Int, model: CloudModel) throws -> String {
        let prompt = """
        Rewrite ONLY the supplied text according to the request.
        Return JSON {"value":"rewritten text"} and nothing else.
        Preserve facts; use at most \(limit) characters.
        Text: \(text)
        Request: \(instruction)
        """
        let output = try decodeObject(cloud(model, text: prompt))
        guard let value = (output["value"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
              !value.isEmpty, value.unicodeScalars.count <= limit else {
            throw NSError(domain: "PocketWeb", code: 1, userInfo: [NSLocalizedDescriptionKey: "AI returned no usable text or exceeded the block length limit."])
        }
        return value
    }

    private static func offlineSite(_ prompt: String) -> [String: Any] {
        let cleaned = prompt.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let idea = cleaned.isEmpty ? "A personal corner of the open web." : String(cleaned.prefix(400))
        let lower = idea.lowercased()
        let theme: String
        if lower.contains("dark") || lower.contains("night") { theme = "night" }
        else if lower.contains("minimal") { theme = "minimal" }
        else if lower.contains("editorial") { theme = "editorial" }
        else { theme = "warm" }
        let title = titleFrom(idea)
        var pages: [[String: Any]] = [
            page("home", "Home", String(title.prefix(110)),
                 "A small independent website, written on this Mac. " + String(idea.prefix(280)),
                 "The idea", idea)
        ]
        if lower.contains("portfolio") || lower.contains("project") {
            pages.append(page("work", "Work", "Selected work",
                              "Projects and experiments, kept on this computer.",
                              "Projects", "Choose Gallery to add photos of the work."))
        }
        if lower.contains("blog") || lower.contains("journal") {
            pages.append(page("notes", "Notes", "Notes",
                              "A page for writing that can go out through the RSS feed.",
                              "Latest", "New notes land here."))
        }
        pages.append(page("about", "About", "About this site",
                          "This page is part of \(title). Edit any line, then publish.",
                          "On this Mac", "Pages stay on this Mac until you publish. Visitors read the copy this Mac is serving."))
        return [
            "schema": "pocketweb.site.v2",
            "title": String(title.prefix(90)),
            "tagline": "Hosted from this Mac",
            "theme": theme,
            "pages": pages
        ]
    }

    private static func page(_ slug: String, _ nav: String, _ heading: String, _ intro: String, _ section: String, _ body: String) -> [String: Any] {
        [
            "slug": slug, "title": String(nav.prefix(70)), "heading": String(heading.prefix(110)),
            "intro": String(intro.prefix(480)),
            "sections": [["title": String(section.prefix(100)), "text": String(body.prefix(950))]]
        ]
    }

    private static func titleFrom(_ prompt: String) -> String {
        var text = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        if let range = text.range(of: #"^(please\s+)?(create|build|make|design|write)\s+(me\s+)?(a|an|the)\s+"#, options: [.regularExpression, .caseInsensitive]) {
            text.removeSubrange(range)
        }
        if let range = text.range(of: #"^a\s+"#, options: [.regularExpression, .caseInsensitive]) {
            text.removeSubrange(range)
        }
        if let range = text.range(of: #"[.!?].*$"#, options: .regularExpression) {
            text.removeSubrange(range)
        }
        text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.count < 2 { text = "My PocketWeb" }
        let titled = String(text.prefix(1)).uppercased() + String(text.dropFirst())
        return String(titled.prefix(90))
    }

    private static func appearance(_ prompt: String, plan: [String: Any]) -> [String: Any]? {
        let lower = prompt.lowercased()
        if lower.contains("page") || lower.contains("section") || lower.contains("photo") || lower.contains("rewrite") { return nil }
        var theme: String?
        var design: [String: String]?
        if lower.contains("dark") || lower.contains("night") {
            theme = "night"
            design = ["background": "#121B2D", "foreground": "#F0F4FC", "accent": "#A9D7FF"]
        } else if lower.contains("warm") {
            theme = "warm"
            design = ["background": "#FAF2E8", "foreground": "#29241F", "accent": "#A34832"]
        } else if lower.contains("minimal") {
            theme = "minimal"
            design = ["background": "#FFFFFF", "foreground": "#1C2326", "accent": "#2A5B60"]
        } else if lower.contains("light") || lower.contains("brighter") {
            theme = "editorial"
            design = ["background": "#FAF8F1", "foreground": "#1B2C2B", "accent": "#32695D"]
        }
        guard let theme else { return nil }
        var next = plan
        next["theme"] = theme
        var tokens = (next["design"] as? [String: Any]) ?? [:]
        design?.forEach { tokens[$0.key] = $0.value }
        next["design"] = tokens
        return next
    }

    private static func shorten(_ plan: [String: Any]) -> [String: Any] {
        var next = plan
        var pages = (next["pages"] as? [[String: Any]]) ?? []
        for i in pages.indices {
            pages[i]["intro"] = firstSentence(pages[i]["intro"] as? String ?? "")
            var sections = (pages[i]["sections"] as? [[String: Any]]) ?? []
            for j in sections.indices {
                sections[j]["text"] = firstSentence(sections[j]["text"] as? String ?? "")
            }
            pages[i]["sections"] = sections
        }
        next["pages"] = pages
        return next
    }

    private static func rewrite(_ prompt: String, plan: [String: Any]) -> [String: Any] {
        let marker = "freshly:"
        let source: String
        if let range = prompt.lowercased().range(of: marker) {
            source = String(prompt[range.upperBound...]).trimmingCharacters(in: .whitespacesAndNewlines)
        } else {
            source = prompt
        }
        let fresh = firstSentence(source)
        let encoded = source
        var next = plan
        var pages = (next["pages"] as? [[String: Any]]) ?? []
        var changed = false
        for i in pages.indices {
            if (pages[i]["intro"] as? String) == encoded || (pages[i]["heading"] as? String) == encoded {
                pages[i]["intro"] = fresh
                changed = true
            }
            var sections = (pages[i]["sections"] as? [[String: Any]]) ?? []
            for j in sections.indices {
                if (sections[j]["text"] as? String) == encoded || (sections[j]["title"] as? String) == encoded {
                    sections[j]["text"] = fresh
                    changed = true
                }
            }
            pages[i]["sections"] = sections
        }
        if !changed, !pages.isEmpty {
            pages[0]["intro"] = fresh
        }
        next["pages"] = pages
        return next
    }

    private static func addPage(_ plan: [String: Any], title: String, slug: String, intro: String) -> [String: Any] {
        var next = plan
        var pages = (next["pages"] as? [[String: Any]]) ?? []
        if pages.contains(where: { ($0["slug"] as? String) == slug }) || pages.count >= 6 { return addSection(plan, title: title, text: intro) }
        pages.append(page(slug, title, title, intro, "Note", intro))
        next["pages"] = pages
        return next
    }

    private static func addSection(_ plan: [String: Any], title: String, text: String) -> [String: Any] {
        var next = plan
        var pages = (next["pages"] as? [[String: Any]]) ?? []
        guard !pages.isEmpty else { return offlineSite(text) }
        var sections = (pages[0]["sections"] as? [[String: Any]]) ?? []
        if sections.count < 5 {
            sections.append(["title": String(title.prefix(100)), "text": String(text.prefix(950))])
            pages[0]["sections"] = sections
        }
        next["pages"] = pages
        return next
    }

    private static func firstSentence(_ text: String) -> String {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if let range = trimmed.range(of: #"[.!?](\s|$)"#, options: .regularExpression) {
            let cut = String(trimmed[..<range.upperBound]).trimmingCharacters(in: .whitespacesAndNewlines)
            if cut.count >= 2 && cut.count < trimmed.count { return String(cut.prefix(950)) }
        }
        if trimmed.count > 90 {
            let cut = String(trimmed.prefix(90))
            if let space = cut.lastIndex(of: " ") { return String(cut[..<space]) + "…" }
            return cut + "…"
        }
        return trimmed.isEmpty ? "A shorter line." : trimmed
    }

    private static func cloudSite(prompt: String, model: CloudModel, starter: [String: Any]? = nil) throws -> [String: Any] {
        let base = starter ?? offlineSite(prompt)
        let skeleton = String(data: try JSONSerialization.data(withJSONObject: base), encoding: .utf8) ?? "{}"
        let instruction = """
        Write a professional website using the starter structure below. Return ONLY JSON in the same schema. Keep the starter layout and theme. Adapt pages and copy to the user's request and language, without inventing facts or credentials. Keep collection sections with kind="collection". Use explicit design hex colors only if requested. Use 2–4 short pages, home first.
        Starter: \(skeleton)
        User: \(prompt)
        """
        return try decodeObject(cloud(model, text: instruction))
    }

    private static func cloudEdit(prompt: String, plan: [String: Any], model: CloudModel) throws -> [String: Any] {
        let current = String(data: try JSONSerialization.data(withJSONObject: plan), encoding: .utf8) ?? "{}"
        let instruction = """
        Revise this existing website JSON. Output ONLY the full pocketweb.site.v2 object. Keep every page slug. Apply this request and nothing else: \(prompt)
        SITE: \(current.prefix(6000))
        """
        return try decodeObject(cloud(model, text: instruction))
    }

    private static let system = "You are PocketWeb's website-building assistant. PocketWeb is an experimental independent-web app: people create, edit and publish their own websites from their phone. Pages are ordinary HTML/CSS and stay on the user's device, which hosts them. A lightweight discovery directory and live relay help visitors reach the phone; they are not a hosted social network or a cloud website builder. AI can run locally or use an explicitly configured cloud provider. Preserve user ownership, intent and existing content. Do not invent product features, guarantees, or facts. Never make up a name for a person or a business: use the name the request gives, and where it gives none, write so that no name is needed. Only mention PocketWeb in public-facing copy when relevant. Follow the task's requested output format exactly."

    private static func cloud(_ model: CloudModel, text: String) throws -> String {
        let (status, data) = try syncData(model.request(text: text, system: system))
        return try model.text(status: status, data: data)
    }

    private static func syncData(_ request: URLRequest) throws -> (Int, Data) {
        let sem = DispatchSemaphore(value: 0)
        var result: Result<(Int, Data), Error> = .failure(NSError(domain: "PocketWeb", code: 2, userInfo: [NSLocalizedDescriptionKey: "No response"]))
        URLSession.shared.dataTask(with: request) { data, response, error in
            if let error { result = .failure(error) }
            else if let http = response as? HTTPURLResponse, let data { result = .success((http.statusCode, data)) }
            sem.signal()
        }.resume()
        sem.wait()
        return try result.get()
    }

    private static func decodeObject(_ output: String) throws -> [String: Any] {
        var start = output.startIndex
        var depth = 0
        var begun = false
        var quoted = false
        var escaped = false
        var index = output.startIndex
        while index < output.endIndex {
            let ch = output[index]
            if !begun {
                if ch == "{" { begun = true; start = index; depth = 1 }
                index = output.index(after: index)
                continue
            }
            if quoted {
                if escaped { escaped = false }
                else if ch == "\\" { escaped = true }
                else if ch == "\"" { quoted = false }
            } else if ch == "\"" { quoted = true }
            else if ch == "{" { depth += 1 }
            else if ch == "}" {
                depth -= 1
                if depth == 0 {
                    let slice = String(output[start...index])
                    guard let data = slice.data(using: .utf8),
                          let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                        throw NSError(domain: "PocketWeb", code: 3, userInfo: [NSLocalizedDescriptionKey: "AI returned malformed JSON"])
                    }
                    return object
                }
            }
            index = output.index(after: index)
        }
        throw NSError(domain: "PocketWeb", code: 4, userInfo: [NSLocalizedDescriptionKey: "AI response was incomplete"])
    }
}
