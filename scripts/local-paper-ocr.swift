import Foundation
import Vision
import AppKit
let options = Array(CommandLine.arguments.dropFirst())
for path in options {
  do {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["zh-Hans", "en-US"]
    request.usesLanguageCorrection = false
    let handler = VNImageRequestHandler(url: URL(fileURLWithPath:path), options: [:])
    try handler.perform([request])
    let text = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator:"\n")
    try text.write(toFile:path+".txt",atomically:true,encoding:.utf8)
  } catch { fputs("OCR error: \(error)\n",stderr);exit(1) }
}
