import Foundation
import Translation
let session = TranslationSession(installedSource: .init(identifier:"en"), target:.init(identifier:"ja"))
let decoder = JSONDecoder()
let encoder = JSONEncoder()
while let line = readLine() {
    let strings = try decoder.decode([String].self,from: Data(line.utf8))
    let requests = strings.enumerated().map { TranslationSession.Request(sourceText:$0.element,clientIdentifier:String($0.offset)) }
    var result = strings
    for response in try await session.translations(from: requests) {
        result[Int(response.clientIdentifier!)!] = response.targetText
    }
    print(String(decoding:try encoder.encode(result),as:UTF8.self))
    fflush(stdout)
}
