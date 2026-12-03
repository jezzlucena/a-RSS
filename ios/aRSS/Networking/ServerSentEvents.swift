import Foundation

/// One server-sent event: its `event` name (`message` when the server sent none) and `data`.
nonisolated struct ServerSentEvent: Sendable, Equatable {
    var event: String
    var data: String
}

/// Incremental text/event-stream parser, a line at a time (the web's `lib/sse.ts`). Feed each
/// line without its newline; an empty line dispatches the event built so far. Multi-line `data:`
/// fields join with newlines, comment lines (`:`) are ignored, `id`/`retry` are accepted but unused.
nonisolated struct SSEParser: Sendable {
    private var eventName = ""
    private var data: [String] = []

    init() {}

    mutating func feed(line rawLine: String) -> ServerSentEvent? {
        let line = rawLine.hasSuffix("\r") ? String(rawLine.dropLast()) : rawLine
        if line.isEmpty { return dispatch() }
        if line.hasPrefix(":") { return nil }
        let field: Substring
        var value: Substring
        if let colon = line.firstIndex(of: ":") {
            field = line[..<colon]
            value = line[line.index(after: colon)...]
            if value.hasPrefix(" ") { value = value.dropFirst() }
        } else {
            field = Substring(line)
            value = ""
        }
        switch field {
        case "event": eventName = String(value)
        case "data": data.append(String(value))
        default: break
        }
        return nil
    }

    /// Flushes an event the stream ended without a terminating blank line.
    mutating func finish() -> ServerSentEvent? { dispatch() }

    private mutating func dispatch() -> ServerSentEvent? {
        defer { eventName = ""; data = [] }
        guard !data.isEmpty else { return nil }
        return ServerSentEvent(event: eventName.isEmpty ? "message" : eventName, data: data.joined(separator: "\n"))
    }
}

/// What `APIClient.stream` hands back once the status line has been checked.
nonisolated enum StreamedResponse: Sendable {
    /// A text/event-stream body, delivered as it arrives.
    case events(AsyncThrowingStream<ServerSentEvent, any Error>)
    /// The server answered with a plain body instead (an older API); the caller decodes it.
    case body(Data)
}
