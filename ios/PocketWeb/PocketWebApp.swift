import SwiftUI
import WebKit
import Speech
import AVFoundation

@main struct PocketWebApp: App {
    var body: some Scene { WindowGroup { HomeView() } }
}
@MainActor final class Website: ObservableObject {
    @Published var words = ""
    @Published var status = "Your own website, in your pocket."
    let root = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("pocketweb").path
    func call(_ action:String, _ value:String = "{}") -> String {
        let pointer: UnsafeMutablePointer<CChar>? = root.withCString { r in
            action.withCString { a in value.withCString { v in pocketweb_call(r,a,v) } }
        }
        guard let pointer else { return "Native engine unavailable" }
        let result = String(cString:pointer)
        pocketweb_free(pointer)
        return result
    }
    func edit() {
        let text = words.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        let document:[String:Any] = ["schema":"pocketweb.edit.v1","site_title":String(text.prefix(90)),
            "pages":[["slug":"my-page","title":String(text.prefix(90)),"paragraphs":[text]]]]
        guard let data=try? JSONSerialization.data(withJSONObject:document),let json=String(data:data,encoding:.utf8) else{return}
        status=call("edit",json)
    }
    func publish(){status=call("publish")}
}
struct HomeView: View {
    @StateObject var website=Website()
    @State var preview=false
    @State var listening=false
    var body: some View {
        NavigationStack {
            Form {
                Section("Describe your website") {
                    TextEditor(text:$website.words).frame(minHeight:120)
                    Button("Speak") { dictate() }
                }
                Section("Your website") {
                    Button("Create preview") { website.edit() }
                    Button("View preview") { preview=true }
                    Button("Sign website") { website.publish() }
                    Text(website.status).font(.footnote)
                }
                Section("Identity") { Button("My public key") { website.status=website.call("identity") } }
            }.navigationTitle("PocketWeb")
              .sheet(isPresented:$preview){ NavigationStack { Preview(root:website.root).toolbar {
                ToolbarItem(placement:.confirmationAction) { Button("Close") { preview=false } }
              }}}
        }
    }
    func dictate() {
        guard let r=SFSpeechRecognizer(),r.supportsOnDeviceRecognition else {
            website.status="On-device speech unavailable"
            return
        }
        SFSpeechRecognizer.requestAuthorization { status in
            guard status == .authorized else {return}
            AVAudioApplication.requestRecordPermission { allowed in
                guard allowed else{return}
                let engine=AVAudioEngine()
                let request=SFSpeechAudioBufferRecognitionRequest()
                request.requiresOnDeviceRecognition=true
                let input=engine.inputNode
                input.installTap(onBus:0,bufferSize:1024,format:input.outputFormat(forBus:0)){buffer,_ in request.append(buffer)}
                do {try engine.start()} catch {return}
                var task:SFSpeechRecognitionTask?
                task=r.recognitionTask(with:request){ result,error in
                    if let result, result.isFinal {
                        let transcript=result.bestTranscription.formattedString
                        Task { @MainActor in website.words=transcript }
                        engine.stop()
                        input.removeTap(onBus:0)
                        request.endAudio()
                        task?.cancel()
                    } else if error != nil {engine.stop();input.removeTap(onBus:0);task?.cancel()}
                }
            }
        }
    }
}
struct Preview: UIViewRepresentable {
    let root:String
    func makeUIView(context:Context)->WKWebView {
        let view=WKWebView()
        let url=URL(fileURLWithPath:root).appendingPathComponent("site/index.html")
        view.loadFileURL(url,allowingReadAccessTo:URL(fileURLWithPath:root).appendingPathComponent("site"))
        return view
    }
    func updateUIView(_ view:WKWebView,context:Context) {}
}
