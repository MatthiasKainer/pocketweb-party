import AppKit
import CryptoKit
import Darwin
import Foundation
import Security
import WebKit

@main
final class MacApp: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    let window = NSWindow(
        contentRect: NSRect(x: 0, y: 0, width: 460, height: 920),
        styleMask: [.titled, .closable, .miniaturizable, .resizable],
        backing: .buffered, defer: false)
    let web: WKWebView
    private let scriptBridge: ScriptBridge
    let root: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("PocketWeb", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }()
    let preview = HTTPServer()
    let lan = HTTPServer()
    var directory: DirectoryLink?
    /// Photos for a new post wait here until the screen asks for them with "takePost".
    var postPhotos: [String] = []
    var linkToken: String?
    var publicURL = ""
    var lanURL = ""
    var hosting = false
    var started = Date()
    var visitors = Set<String>()
    var bytesServed: Int64 = 0
    let defaults = UserDefaults.standard

    private static let shared = MacApp()

    override init() {
        let bridge = ScriptBridge()
        scriptBridge = bridge
        let controller = WKUserContentController()
        controller.add(bridge, name: "pocket")
        controller.addUserScript(WKUserScript(
            source: "window.PocketBridge={post:function(raw){window.webkit.messageHandlers.pocket.postMessage(raw);}};",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let config = WKWebViewConfiguration()
        config.userContentController = controller
        web = WKWebView(frame: .zero, configuration: config)
        super.init()
        scriptBridge.owner = self
    }

    static func main() {
        let app = NSApplication.shared
        app.delegate = shared
        app.setActivationPolicy(.regular)
        app.run()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        window.title = "PocketWeb"
        window.backgroundColor = NSColor(calibratedRed: 0.97, green: 0.95, blue: 0.91, alpha: 1)
        window.contentView = web
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        web.navigationDelegate = self
        preview.handler = { [weak self] target in self?.serve(target, ui: true) ?? .init(status: 500, mime: "text/plain", body: Data()) }
        lan.handler = { [weak self] target in self?.serve(target, ui: false) ?? .init(status: 500, mime: "text/plain", body: Data()) }
        try? preview.start(port: 8788, loopbackOnly: true)
        resumeIfNeeded()
        web.load(URLRequest(url: URL(string: "http://127.0.0.1:8788/app/index.html")!))
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        web.evaluateJavaScript("var n=document.getElementById('engine-name');if(n)n.textContent='On this Mac';", completionHandler: nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        let raw = message.body as? String ?? ""
        guard let data = raw.data(using: .utf8),
              let msg = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let id = msg["id"] as? String else { return }
        let method = msg["method"] as? String ?? ""
        let params = msg["params"] as? [String: Any] ?? [:]
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self else { return }
            let answer = self.handle(method, params)
            self.resolve(id, answer)
        }
    }

    private func resolve(_ id: String, _ object: [String: Any]) {
        let payload = Engine.json(object)
        let script = "window.PocketNative&&PocketNative.__resolve(\(js(id)),\(js(payload)))"
        DispatchQueue.main.async { [weak self] in
            self?.web.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    private func js(_ text: String) -> String {
        let data = try? JSONSerialization.data(withJSONObject: [text])
        let wrapped = data.flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
        return String(wrapped.dropFirst().dropLast())
    }

    private func handle(_ method: String, _ params: [String: Any]) -> [String: Any] {
        switch method {
        case "build":
            return generate(prompt: params["prompt"] as? String ?? "", fresh: true, preset: params["preset"] as? [String: Any] ?? [:])
        case "update":
            if let field = params["rewriteField"] as? String, !field.isEmpty {
                return rewriteBlock(field: field, prompt: params["prompt"] as? String ?? "")
            }
            return generate(prompt: params["prompt"] as? String ?? "", fresh: false)
        case "save":
            guard let plan = params["plan"] else { return ["error": "Missing site"] }
            let saved = Engine.call(root.path, "save", Engine.json(plan))
            if saved["error"] != nil { return saved }
            return planResponse(saved)
        case "interviewQuestion":
            return ["question": params["next"] as? String ?? ""]
        case "createContent":
            guard let draft = params["draft"] else { return ["error": "Missing content draft."] }
            if bool(params["polish"]) == true { return ["error": "Article generation is not yet available on this Mac. Your conversation is kept."] }
            let result = Engine.call(root.path, "content_create", Engine.json(draft))
            if result["error"] != nil { return result }
            var response = planResponse(result)
            response["pageSlug"] = result["pageSlug"]
            return response
        case "theme":
            let patch: [String: Any] = ["schema": "pocketweb.patch.v1", "theme": params["theme"] as? String ?? "warm"]
            let result = Engine.call(root.path, "patch", Engine.json(patch))
            if result["error"] != nil { return result }
            return planResponse(result)
        case "structure":
            let result = Engine.call(root.path, "structure", Engine.json(params))
            if result["error"] != nil { return result }
            return planResponse(result)
        case "pickPost":
            DispatchQueue.main.async { [weak self] in self?.pickPost() }
            return ["ok": true]
        case "takePost":
            let images = postPhotos
            postPhotos = []
            return ["images": images]
        case "dropPost":
            for name in params["images"] as? [String] ?? [] where name.range(of: #"^media/[0-9A-F]{32}\.jpg$"#, options: .regularExpression) != nil {
                try? FileManager.default.removeItem(at: root.appendingPathComponent("site/" + name))
            }
            return ["ok": true]
        case "post":
            let result = Engine.call(root.path, "post", Engine.json(params))
            if result["error"] != nil { return result }
            // A site that has been published before is signed again, so the post is part of it.
            if FileManager.default.fileExists(atPath: root.appendingPathComponent("site/manifest.json").path) { _ = Engine.call(root.path, "publish") }
            var out = planResponse(result)
            out["slug"] = result["slug"]
            return out
        case "undo", "redo", "clear":
            let step = Engine.call(root.path, method)
            if method == "clear" { stopHosting() }
            if step["error"] != nil { return step }
            return planResponse(step)
        case "models":
            return ["ready": CloudModel.saved(defaults).ready, "nano": "none"]
        case "status":
            return status()
        case "publish":
            return publish(params)
        case "identity":
            return Engine.call(root.path, "identity")
        case "addMedia":
            DispatchQueue.main.async { [weak self] in self?.pickMedia(params) }
            let kind = params["kind"] as? String ?? "photo"
            return ["ok": true, "message": kind == "gallery" ? "Choose one or more photos." : "Choose a file on this Mac."]
        case "setKeepAwake":
            let on = bool(params["on"]) ?? true
            defaults.set(on, forKey: "keepAwake")
            if !on { stopHosting() }
            return ["ok": true, "keep_awake": on, "background": true, "message": on ? "This Mac keeps serving while the app is open." : "Hosting is paused."]
        case "settings":
            DispatchQueue.main.async { [weak self] in self?.showSettings() }
            return ["ok": true]
        case "dictate":
            return ["error": "Type on this Mac, or use the microphone button once Speech is allowed."]
        case "copy":
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(params["text"] as? String ?? "", forType: .string)
            return ["ok": true]
        case "share", "open":
            if let text = params["text"] as? String ?? params["url"] as? String, let url = URL(string: text) {
                DispatchQueue.main.async { NSWorkspace.shared.open(url) }
            }
            return ["ok": true]
        case "read":
            let file = root.appendingPathComponent("site/index.html")
            let html = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
            return html.isEmpty ? ["error": "not found"] : ["html": html]
        case "cancel":
            return ["ok": true]
        default:
            return ["error": "Unknown action"]
        }
    }

    private func generate(prompt: String, fresh: Bool, preset: [String: Any] = [:]) -> [String: Any] {
        let words = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        if words.isEmpty { return ["error": "Describe what to build or change."] }
        let model = CloudModel.saved(defaults)
        let made: Result<[String: Any], Error>
        if !fresh, let plan = currentPlan() {
            made = Planner.update(prompt: words, plan: plan, model: model)
        } else {
            var options = preset
            options["prompt"] = words
            options["seed"] = Int.random(in: 0..<1_000_000_000)
            let previous = currentPlan()
            let priorDesign = previous?["design"] as? [String: Any]
            options["previous_layout"] = priorDesign?["layout"] as? String ?? defaults.string(forKey: "lastStarterLayout") ?? ""
            options["previous_theme"] = previous?["theme"] as? String ?? defaults.string(forKey: "lastStarterTheme") ?? ""
            let starter = Engine.call(root.path, "starter", Engine.json(options))
            guard let plan = starter["plan"] as? [String: Any] else { return ["error": starter["error"] as? String ?? "Could not prepare template"] }
            made = Planner.build(prompt: words, model: model, starter: plan)
        }
        switch made {
        case .failure(let error):
            return ["error": error.localizedDescription]
        case .success(let plan):
            let saved = Engine.call(root.path, "generate", Engine.json(plan))
            if saved["error"] != nil { return saved }
            if fresh {
                let design = plan["design"] as? [String: Any]
                defaults.set(design?["layout"] as? String ?? "", forKey: "lastStarterLayout")
                defaults.set(plan["theme"] as? String ?? "", forKey: "lastStarterTheme")
            }
            var response = planResponse(saved)
            response["engine"] = model.ready ? model.provider : "mac"
            response["ok"] = true
            return response
        }
    }

    private func rewriteBlock(field: String, prompt: String) -> [String: Any] {
        let parts = field.split(separator: ":").map(String.init)
        guard let slug = parts.first, let plan = currentPlan(),
              let pages = plan["pages"] as? [[String: Any]],
              let page = pages.first(where: { ($0["slug"] as? String) == slug }) else {
            return ["error": "This text block is no longer available."]
        }
        let text: String
        let limit: Int
        if parts.count == 2, ["heading", "intro"].contains(parts[1]) {
            text = page[parts[1]] as? String ?? ""
            limit = parts[1] == "heading" ? 110 : 480
        } else if parts.count == 4, parts[1] == "section", let index = Int(parts[2]),
                  let sections = page["sections"] as? [[String: Any]], sections.indices.contains(index),
                  ["title", "text"].contains(parts[3]) {
            text = sections[index][parts[3]] as? String ?? ""
            limit = parts[3] == "title" ? 100 : 950
        } else { return ["error": "Invalid text block."] }
        let model = CloudModel.saved(defaults)
        guard model.ready else { return ["error": "Set a \(model.name) key in Settings to rewrite selected text."] }
        do {
            let value = try Planner.rewriteBlock(text: text, instruction: prompt, limit: limit, model: model)
            guard value != text else { return ["error": "AI returned the same text."] }
            let saved = Engine.call(root.path, "inline", Engine.json(["field": field, "value": value]))
            if saved["error"] != nil { return saved }
            stopHosting()
            var response = planResponse(saved)
            response["engine"] = model.provider
            return response
        } catch { return ["error": error.localizedDescription] }
    }

    private func currentPlan() -> [String: Any]? {
        let state = Engine.call(root.path, "plan")
        return state["plan"] as? [String: Any]
    }

    private func planResponse(_ saved: [String: Any]) -> [String: Any] {
        let state = Engine.call(root.path, "plan")
        let plan = state["plan"] as? [String: Any]
        let bytes = (try? Data(contentsOf: root.appendingPathComponent("site/index.html")))?.count ?? 0
        var out: [String: Any] = ["ok": true, "bytes": bytes, "can_undo": state["can_undo"] as? Bool ?? false, "can_redo": state["can_redo"] as? Bool ?? false]
        if let plan { out["plan"] = plan }
        if saved["error"] != nil { return saved }
        return out
    }

    private func publish(_ params: [String: Any]) -> [String: Any] {
        let signed = Engine.call(root.path, "publish")
        if signed["error"] != nil || (signed["ok"] as? Bool) == false { return signed["error"] == nil ? ["error": "Could not sign the site"] : signed }
        let visibility = (params["visibility"] as? String) == "link" ? "link" : "public"
        let address = (params["address"] as? String ?? "").lowercased()
        defaults.set(address, forKey: "address")
        defaults.set(visibility, forKey: "visibility")
            let keep = bool(params["keep_awake"]) ?? true
        defaults.set(keep, forKey: "keepAwake")
        linkToken = visibility == "link" ? randomToken() : nil
        publicURL = ""
        var record: [String: Any]?
        if visibility == "public" { record = publicRecord() }
        do { try startLAN() } catch {
            return ["error": error.localizedDescription]
        }
        directory?.stop()
        if let record {
            publicURL = record["direct"] as? String ?? ""
            let link = DirectoryLink(root: root, record: record) { [weak self] in self?.publicRecord() }
            link.start()
            directory = link
        }
        hosting = true
        started = Date()
        writeResume(record)
        var snap = status()
        snap["ok"] = true
        snap["sequence"] = signed["sequence"] as Any
        snap["public_url"] = publicURL
        snap["url"] = lanURL
        snap["hosting"] = true
        snap["keep_awake"] = keep
        return snap
    }

    private func publicAddress() -> String? {
        let ident = Engine.call(root.path, "identity")
        guard let hex = ident["public_key"] as? String, hex.count == 64, let raw = Data(hex: hex) else { return nil }
        let digest = SHA256.hash(data: raw).map { String(format: "%02x", $0) }.joined()
        return "https://pocketweb.party/s/\(digest)/"
    }

    private func publicRecord() -> [String: Any]? {
        guard let direct = publicAddress() else { return nil }
        let ad = Engine.call(root.path, "advertise", Engine.json(["direct": direct, "onion": ""]))
        if ad["error"] != nil || (ad["ok"] as? Bool) != true { return nil }
        return ad
    }

    private func startLAN() throws {
        lan.stop()
        try lan.start(port: 8790, loopbackOnly: false)
        lanURL = "http://\(localAddress()):8790/"
        if let token = linkToken { lanURL += "?k=\(token)" }
    }

    private func stopHosting() {
        hosting = false
        directory?.stop()
        directory = nil
        lan.stop()
        try? FileManager.default.removeItem(at: root.appendingPathComponent("host-resume.json"))
    }

    private func resumeIfNeeded() {
        let file = root.appendingPathComponent("host-resume.json")
        guard let data = try? Data(contentsOf: file),
              let saved = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        linkToken = saved["token"] as? String
        if let record = saved["record"] as? [String: Any] { publicURL = record["direct"] as? String ?? "" }
        try? startLAN()
        if let record = saved["record"] as? [String: Any] {
            let link = DirectoryLink(root: root, record: record) { [weak self] in self?.publicRecord() }
            link.start()
            directory = link
        }
        hosting = true
        started = Date()
    }

    private func writeResume(_ record: [String: Any]?) {
        var saved: [String: Any] = ["root": root.path]
        if let linkToken { saved["token"] = linkToken }
        if let record { saved["record"] = record }
        if let data = try? JSONSerialization.data(withJSONObject: saved) {
            try? data.write(to: root.appendingPathComponent("host-resume.json"))
        }
    }

    private func status() -> [String: Any] {
        let state = Engine.call(root.path, "plan")
        let plan = state["plan"] as? [String: Any]
        let bytes = (try? Data(contentsOf: root.appendingPathComponent("site/index.html")))?.count ?? 0
        var out: [String: Any] = [
            "published": hosting,
            "hosting": hosting,
            "url": lanURL,
            "public_url": publicURL,
            "public_address": publicAddress() ?? "",
            "visitors": visitors.count,
            "bytes_served": bytesServed,
            "uptime_secs": hosting ? Int(Date().timeIntervalSince(started)) : 0,
            "bytes": bytes,
            "sequence": 0,
            "prefs": [
                "address": defaults.string(forKey: "address") ?? "",
                "visibility": defaults.string(forKey: "visibility") ?? "public",
                "keep_awake": defaults.object(forKey: "keepAwake") as? Bool ?? true
            ],
            "nano": false,
            "can_undo": state["can_undo"] as? Bool ?? false,
            "can_redo": state["can_redo"] as? Bool ?? false
        ]
        if let plan { out["draft"] = plan }
        if let data = try? Data(contentsOf: root.appendingPathComponent("stats.json")),
           let stats = try? JSONSerialization.jsonObject(with: data) { out["stats"] = stats }
        return out
    }

    private func serve(_ target: String, ui: Bool) -> HTTPServer.HTTPResponse {
        let path = target.split(separator: "?", maxSplits: 1).first.map(String.init) ?? "/"
        let query = target.split(separator: "?", maxSplits: 1).dropFirst().first.map(String.init) ?? ""
        if !ui {
            if let token = linkToken, !query.contains("k=\(token)") {
                return .init(status: 401, mime: "text/plain; charset=utf-8", body: Data("This link needs its key.".utf8))
            }
        }
        if ui && path.hasPrefix("/app/") {
            let rel = String(path.dropFirst(5))
            if let file = uiFile(rel) { return HTTPServer.fileResponse(file, rel: "app/" + rel) }
            return .init(status: 404, mime: "text/plain; charset=utf-8", body: Data("Not found".utf8))
        }
        let rel = (path == "/" ? "index.html" : String(path.dropFirst()))
        if rel.range(of: #"^[A-Za-z0-9_./-]{1,160}$"#, options: .regularExpression) == nil || rel.split(separator: "/").contains(where: { $0 == ".." || $0.hasPrefix(".") }) {
            return .init(status: 404, mime: "text/plain; charset=utf-8", body: Data("Not found".utf8))
        }
        let file = root.appendingPathComponent("site").appendingPathComponent(rel)
        guard FileManager.default.fileExists(atPath: file.path) else {
            return .init(status: 404, mime: "text/plain; charset=utf-8", body: Data("Not found".utf8))
        }
        let response = HTTPServer.fileResponse(file, rel: rel)
        if !ui {
            bytesServed += Int64(response.body.count)
            visitors.insert("visitor")
        }
        return response
    }

    private func uiFile(_ rel: String) -> URL? {
        guard !rel.contains(".."), let base = Bundle.main.resourceURL?.appendingPathComponent("ui") else { return nil }
        let file = base.appendingPathComponent(rel)
        return FileManager.default.fileExists(atPath: file.path) ? file : nil
    }

    private func pickPost() {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.allowsMultipleSelection = true
        panel.allowedContentTypes = [.image]
        panel.message = "Choose one or more photos"
        guard panel.runModal() == .OK else { return }
        let media = root.appendingPathComponent("site/media")
        var paths: [String] = []
        do {
            try FileManager.default.createDirectory(at: media, withIntermediateDirectories: true)
            for url in panel.urls.prefix(12) {
                let dest = media.appendingPathComponent(UUID().uuidString.replacingOccurrences(of: "-", with: "") + ".jpg")
                try Photos.saveJPEG(from: url, to: dest)
                paths.append("media/" + dest.lastPathComponent)
            }
        } catch {
            mediaNotice("Could not import media: " + error.localizedDescription, error: true)
            return
        }
        postPhotos = paths
        web.evaluateJavaScript("window.__pocket&&__pocket.compose&&__pocket.compose()", completionHandler: nil)
    }

    private func pickMedia(_ params: [String: Any]) {
        let slug = (params["slug"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "home"
        let pages = currentPlan()?["pages"] as? [[String: Any]]
        guard let page = pages?.first(where: { ($0["slug"] as? String) == slug }) else {
            mediaNotice("This page is no longer available.", error: true)
            return
        }
        let count = (page["sections"] as? [[String: Any]])?.count ?? 0
        let insertion = params["insertAt"] as? Int ?? count
        guard count < 5, insertion >= 0, insertion <= count else {
            mediaNotice("Cannot insert media here. A page can hold up to five sections.", error: true)
            return
        }
        let video = (params["kind"] as? String) == "video"
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.allowsMultipleSelection = !video && ((params["kind"] as? String) == "gallery" || bool(params["multiple"]) == true)
        panel.allowedContentTypes = video ? [.mpeg4Movie] : [.image]
        panel.message = panel.allowsMultipleSelection ? "Choose one or more photos" : "Choose a photo or video"
        guard panel.runModal() == .OK else { return }
        let gallery = panel.allowsMultipleSelection
        let media = root.appendingPathComponent("site/media")
        var paths: [String] = []
        do {
            try FileManager.default.createDirectory(at: media, withIntermediateDirectories: true)
            for url in panel.urls.prefix(12) {
                let name = UUID().uuidString.replacingOccurrences(of: "-", with: "")
                let dest = media.appendingPathComponent(name + (video ? ".mp4" : ".jpg"))
                if video { try FileManager.default.copyItem(at: url, to: dest) }
                else { try Photos.saveJPEG(from: url, to: dest) }
                paths.append("media/" + dest.lastPathComponent)
            }
        } catch {
            mediaNotice("Could not import media: " + error.localizedDescription, error: true)
            return
        }
        guard !paths.isEmpty else { return }
        var command: [String: Any] = ["action": "add-section", "slug": slug, "insert_at": insertion, "kind": gallery ? "gallery" : "text", "title": gallery ? "Gallery" : video ? "Video" : "Photo"]
        if video { command["video"] = paths[0] } else { command["images"] = paths }
        let result = Engine.call(root.path, "structure", Engine.json(command))
        if let error = result["error"] as? String {
            mediaNotice(error, error: true)
            return
        }
        stopHosting()
        let state = Engine.call(root.path, "plan")
        if let plan = state["plan"] {
            let payload = Engine.json(["draft": plan, "can_undo": state["can_undo"] as? Bool ?? false, "can_redo": state["can_redo"] as? Bool ?? false])
            let quoted = js(payload)
            web.evaluateJavaScript("window.__pocket&&__pocket.onPlan&&__pocket.onPlan(\(quoted))", completionHandler: nil)
        }
        mediaNotice(video ? "Added video" : gallery ? "Added photos" : "Added photo", error: false)
    }

    private func mediaNotice(_ message: String, error: Bool) {
        web.evaluateJavaScript("window.__pocket&&__pocket.note&&__pocket.note(\(js(message)),\(error ? "true" : "false"))", completionHandler: nil)
    }

    private func bool(_ value: Any?) -> Bool? {
        if let flag = value as? Bool { return flag }
        if let number = value as? NSNumber { return number.boolValue }
        return nil
    }

    private func showSettings() {
        let alert = NSAlert()
        alert.messageText = "Cloud model"
        alert.informativeText = "This Mac has no Gemini Nano. Leave the key empty to build on the Mac, or connect a model. A key is only sent to its own provider."
        let ids = CloudModel.providers
        let picker = NSPopUpButton(frame: .zero, pullsDown: false)
        picker.addItems(withTitles: ids.map { $0 == "ollama" ? "Ollama on my network" : (CloudModel.names[$0] ?? $0) + " with my key" })
        let key = NSSecureTextField(frame: .zero)
        let url = NSTextField(frame: .zero)
        url.placeholderString = CloudModel.localOllama
        url.stringValue = defaults.string(forKey: "ollamaURL") ?? ""
        let model = NSTextField(frame: .zero)
        var keys = Dictionary(uniqueKeysWithValues: ids.map { ($0, CloudModel.savedKey($0, defaults)) })
        var models = Dictionary(uniqueKeysWithValues: ids.map { ($0, defaults.string(forKey: "model_" + $0) ?? "") })
        var shown = CloudModel.saved(defaults).provider
        picker.selectItem(at: ids.firstIndex(of: shown) ?? 0)
        let keep = {
            keys[shown] = key.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            models[shown] = model.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let show = {
            shown = ids[picker.indexOfSelectedItem]
            key.placeholderString = (CloudModel.names[shown] ?? shown) + " API key"
            key.stringValue = keys[shown] ?? ""
            key.isHidden = shown == "ollama"
            url.isHidden = shown != "ollama"
            model.placeholderString = "Model: " + (CloudModel.defaults[shown] ?? "")
            model.stringValue = models[shown] ?? ""
        }
        show()
        let change = SettingsChange { keep(); show() }
        picker.target = change
        picker.action = #selector(SettingsChange.run)
        let stack = NSStackView(views: [picker, key, url, model])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.frame = NSRect(x: 0, y: 0, width: 300, height: 124)
        for view in [key, url, model] { view.widthAnchor.constraint(equalToConstant: 300).isActive = true }
        alert.accessoryView = stack
        alert.addButton(withTitle: "Save")
        alert.addButton(withTitle: "Cancel")
        // The menu only holds its target weakly.
        if withExtendedLifetime(change, { alert.runModal() }) == .alertFirstButtonReturn {
            keep()
            defaults.set(shown, forKey: "provider")
            defaults.set(url.stringValue.trimmingCharacters(in: .whitespacesAndNewlines), forKey: "ollamaURL")
            for id in ids {
                CloudModel.saveKey(id, keys[id] ?? "")
                defaults.set(models[id] ?? "", forKey: "model_" + id)
            }
            // A build may be waiting for a model to be set up.
            web.evaluateJavaScript("window.__pocket&&__pocket.models&&__pocket.models()", completionHandler: nil)
        }
    }

    private func randomToken() -> String {
        var bytes = [UInt8](repeating: 0, count: 9)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return bytes.map { String(format: "%02x", $0) }.joined()
    }

    private func localAddress() -> String {
        var address = "127.0.0.1"
        var ifaddr: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&ifaddr) == 0, let first = ifaddr else { return address }
        defer { freeifaddrs(first) }
        var ptr: UnsafeMutablePointer<ifaddrs>? = first
        while let current = ptr {
            let flags = Int32(current.pointee.ifa_flags)
            if let sa = current.pointee.ifa_addr {
                let family = sa.pointee.sa_family
                if family == UInt8(AF_INET) && (flags & Int32(IFF_UP)) != 0 && (flags & Int32(IFF_LOOPBACK)) == 0 {
                    var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                    if getnameinfo(sa, socklen_t(sa.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST) == 0 {
                        address = String(cString: host)
                        break
                    }
                }
            }
            ptr = current.pointee.ifa_next
        }
        return address
    }
}

final class ScriptBridge: NSObject, WKScriptMessageHandler {
    weak var owner: MacApp?
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        owner?.userContentController(controller, didReceive: message)
    }
}

private extension Data {
    init?(hex: String) {
        let chars = Array(hex)
        guard chars.count % 2 == 0 else { return nil }
        var out = Data()
        var i = 0
        while i < chars.count {
            guard let byte = UInt8(String(chars[i...i+1]), radix: 16) else { return nil }
            out.append(byte)
            i += 2
        }
        self = out
    }
}

/// Lets the provider menu in Settings switch the fields below it.
private final class SettingsChange: NSObject {
    let change: () -> Void
    init(_ change: @escaping () -> Void) { self.change = change }
    @objc func run() { change() }
}
