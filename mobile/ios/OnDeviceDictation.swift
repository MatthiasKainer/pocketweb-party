import Foundation
import Speech
import AVFoundation

/// iOS reference dictation path. iOS 26 SpeechAnalyzer/SpeechTranscriber
/// should be considered for the full app; this uses the widely known older API.
/// Requires NSMicrophoneUsageDescription and NSSpeechRecognitionUsageDescription.
final class OnDeviceDictation {
    private let engine = AVAudioEngine()
    private let speech = SFSpeechRecognizer()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?

    func start(onText: @escaping (String) -> Void, onFailure: @escaping (Error) -> Void) throws {
        guard let speech = speech, speech.supportsOnDeviceRecognition else {
            throw DictationError.unavailable
        }
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = false
        req.requiresOnDeviceRecognition = true
        request = req

        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
            req.append(buffer)
        }
        engine.prepare()
        try engine.start()
        task = speech.recognitionTask(with: req) { [weak self] result, error in
            if let result, result.isFinal {
                onText(result.bestTranscription.formattedString)
                self?.stop()
            }
            if let error {
                onFailure(error)
                self?.stop()
            }
        }
    }

    func stop() {
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
    }

    enum DictationError: Error { case unavailable }
}
