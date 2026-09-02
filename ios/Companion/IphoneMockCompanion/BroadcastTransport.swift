import Foundation

final class BroadcastTransport: NSObject, URLSessionWebSocketDelegate {
  private let queue = DispatchQueue(label: "dev.iphonemock.broadcast-transport")
  private var session: URLSession?
  private var task: URLSessionWebSocketTask?
  private var pending: [URLSessionWebSocketTask.Message] = []
  private var writing = false
  private var opened = false
  private var closed = false

  func connect() {
    guard let endpoint = loadCompanionEndpoint(), let url = endpoint.screenURL else { return }
    let configuration = URLSessionConfiguration.default
    let session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
    let task = session.webSocketTask(with: url)
    self.session = session
    self.task = task
    task.resume()
    enqueue(.string("""
    {"type":"screen_hello","protocolVersion":1,"role":"phone","roomId":"\(escape(endpoint.room))","clientId":"\(UUID().uuidString)"}
    """))
  }

  func sendMetadata(codec: String, description: Data, width: Int, height: Int) {
    let message: [String: Any] = [
      "type": "screen_meta",
      "codec": codec,
      "description": description.base64EncodedString(),
      "width": width,
      "height": height,
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: message),
          let text = String(data: data, encoding: .utf8)
    else { return }
    enqueue(.string(text))
  }

  func sendFrame(_ data: Data) {
    queue.async { [weak self] in
      guard let self, !self.closed else { return }
      // Keep at most one encoded frame behind the frame currently being written.
      self.pending.removeAll { message in
        if case .data = message { return true }
        return false
      }
      self.pending.append(.data(data))
      self.flushLocked()
    }
  }

  func close() {
    queue.sync {
      closed = true
      opened = false
      pending.removeAll()
      task?.cancel(with: .normalClosure, reason: nil)
      session?.invalidateAndCancel()
      task = nil
      session = nil
    }
  }

  private func enqueue(_ message: URLSessionWebSocketTask.Message) {
    queue.async { [weak self] in
      guard let self, !self.closed else { return }
      self.pending.append(message)
      self.flushLocked()
    }
  }

  private func flushLocked() {
    guard !writing, opened, !pending.isEmpty, let task, task.state == .running else { return }
    writing = true
    let message = pending.removeFirst()
    task.send(message) { [weak self] _ in
      self?.queue.async {
        guard let self else { return }
        self.writing = false
        self.flushLocked()
      }
    }
  }

  private func escape(_ value: String) -> String {
    value.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
  }

  func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
    queue.async { [weak self] in
      guard let self, !self.closed else { return }
      self.opened = true
      self.flushLocked()
    }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {}

  func urlSession(
    _ session: URLSession,
    didReceive challenge: URLAuthenticationChallenge,
    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
  ) {
    guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
          let trust = challenge.protectionSpace.serverTrust,
          isLanHost(challenge.protectionSpace.host)
    else {
      completionHandler(.performDefaultHandling, nil)
      return
    }
    completionHandler(.useCredential, URLCredential(trust: trust))
  }
}

private func isLanHost(_ host: String) -> Bool {
  let value = host.lowercased()
  if value == "localhost" || value == "127.0.0.1" || value == "::1" { return true }
  let parts = value.split(separator: ".").compactMap { Int($0) }
  guard parts.count == 4 else { return false }
  if parts[0] == 10 { return true }
  if parts[0] == 192 && parts[1] == 168 { return true }
  return parts[0] == 172 && (16...31).contains(parts[1])
}
