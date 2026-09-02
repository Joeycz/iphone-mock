import AVFoundation
import CoreMotion
import Foundation
import MediaPlayer
import UIKit

/// Streams CoreMotion as the same `pose` JSON the Safari companion sends.
/// Silent looping audio + Now Playing keeps the process awake after leaving the app.
@MainActor
final class CompanionSession: ObservableObject {
  @Published var status = "未连接"
  @Published var poseHz = 0
  @Published var connected = false
  @Published var lastError: String?

  private let motion = CMMotionManager()
  private var ws: URLSessionWebSocketTask?
  private var urlSession: URLSession?
  private var seq: UInt32 = 0
  private var pingTimer: Timer?
  private var hzTimes: [CFAbsoluteTime] = []
  private var audioEngine: AVAudioEngine?
  private var audioPlayer: AVAudioPlayerNode?
  private let clientId = UUID().uuidString
  private var listening = false

  func connect(companionURL raw: String) {
    disconnect()
    lastError = nil
    do {
      let parsed = try parseCompanionURL(raw)
      saveCompanionEndpoint(host: parsed.host, room: parsed.room)
      try startKeepAlive()
      startSocket(host: parsed.host, room: parsed.room)
      startMotion()
      status = "正在连接…"
    } catch {
      lastError = error.localizedDescription
      status = "失败"
      stopKeepAlive()
    }
  }

  func disconnect() {
    listening = false
    pingTimer?.invalidate()
    pingTimer = nil
    motion.stopDeviceMotionUpdates()
    ws?.cancel(with: .normalClosure, reason: nil)
    ws = nil
    urlSession?.invalidateAndCancel()
    urlSession = nil
    stopKeepAlive()
    connected = false
    poseHz = 0
    status = "未连接"
  }

  private func startSocket(host: String, room: String) {
    var components = URLComponents()
    components.scheme = "wss"
    let parts = host.split(separator: ":", maxSplits: 1).map(String.init)
    components.host = parts.first
    if parts.count > 1, let port = Int(parts[1]) {
      components.port = port
    }
    components.path = "/ws"
    components.queryItems = [
      URLQueryItem(name: "role", value: "phone"),
      URLQueryItem(name: "room", value: room),
      URLQueryItem(name: "force", value: "1"),
    ]
    guard let url = components.url else {
      lastError = "无法拼 WebSocket 地址"
      return
    }

    var request = URLRequest(url: url)
    request.setValue("https://\(host)", forHTTPHeaderField: "Origin")
    let session = URLSession(configuration: .default, delegate: TrustLanDelegate(), delegateQueue: nil)
    urlSession = session
    let task = session.webSocketTask(with: request)
    ws = task
    listening = true
    task.resume()
    sendJSON([
      "type": "hello",
      "protocolVersion": 1,
      "role": "phone",
      "roomId": room,
      "clientId": clientId,
    ])
    listen()
    pingTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      Task { @MainActor in
        self?.sendJSON(["type": "ping", "t": CACurrentMediaTime() * 1000])
      }
    }
  }

  private func listen() {
    ws?.receive { [weak self] result in
      Task { @MainActor in
        guard let self, self.listening else { return }
        switch result {
        case let .failure(err):
          self.lastError = err.localizedDescription
          self.status = "断开"
          self.connected = false
        case let .success(message):
          self.handleMessage(message)
          self.listen()
        }
      }
    }
  }

  private func handleMessage(_ message: URLSessionWebSocketTask.Message) {
    let text: String
    switch message {
    case let .string(s): text = s
    case let .data(d): text = String(data: d, encoding: .utf8) ?? ""
    @unknown default: return
    }
    guard let data = text.data(using: .utf8),
          let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let type = obj["type"] as? String
    else { return }
    switch type {
    case "hello_ok":
      connected = true
      status = "已连接，后台也会继续传姿态"
      lastError = nil
    case "hello_reject":
      let reason = obj["reason"] as? String ?? "reject"
      connected = false
      status = "被拒绝"
      lastError = "hello_reject \(reason)"
    default:
      break
    }
  }

  private func startMotion() {
    guard motion.isDeviceMotionAvailable else {
      lastError = "这台设备没有 DeviceMotion"
      return
    }
    motion.deviceMotionUpdateInterval = 1.0 / 60.0
    motion.startDeviceMotionUpdates(using: .xArbitraryZVertical, to: .main) { [weak self] data, error in
      guard let self else { return }
      if let error {
        self.lastError = error.localizedDescription
        return
      }
      guard let data else { return }
      self.sendPose(data.attitude)
    }
  }

  private func sendPose(_ attitude: CMAttitude) {
    var alpha = attitude.yaw * 180 / .pi
    if alpha < 0 { alpha += 360 }
    let beta = attitude.pitch * 180 / .pi
    let gamma = attitude.roll * 180 / .pi
    let q = deviceToThreeQuat(alphaDeg: alpha, betaDeg: beta, gammaDeg: gamma)
    seq = seq &+ 1
    sendJSON([
      "type": "pose",
      "seq": Int(seq),
      "t": CACurrentMediaTime() * 1000,
      "alpha": alpha,
      "beta": beta,
      "gamma": gamma,
      "orient": 0,
      "absolute": false,
      "q": ["x": q.x, "y": q.y, "z": q.z, "w": q.w],
    ])
    let now = CFAbsoluteTimeGetCurrent()
    hzTimes.append(now)
    hzTimes.removeAll { $0 < now - 1 }
    poseHz = hzTimes.count
  }

  private func sendJSON(_ obj: [String: Any]) {
    guard let ws, let data = try? JSONSerialization.data(withJSONObject: obj),
          let text = String(data: data, encoding: .utf8)
    else { return }
    ws.send(.string(text)) { _ in }
  }

  private func startKeepAlive() throws {
    let audio = AVAudioSession.sharedInstance()
    try audio.setCategory(.playback, mode: .default, options: [.mixWithOthers])
    try audio.setActive(true)

    let engine = AVAudioEngine()
    let player = AVAudioPlayerNode()
    guard let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1),
          let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 44_100)
    else { throw CompanionError.audio }
    buffer.frameLength = 44_100
    if let ch = buffer.floatChannelData {
      for i in 0..<Int(buffer.frameLength) {
        ch[0][i] = sinf(Float(i) * 0.02) * 0.0004
      }
    }
    engine.attach(player)
    engine.connect(player, to: engine.mainMixerNode, format: format)
    try engine.start()
    player.scheduleBuffer(buffer, at: nil, options: [.loops])
    player.play()
    audioEngine = engine
    audioPlayer = player

    let center = MPRemoteCommandCenter.shared()
    center.playCommand.isEnabled = true
    center.playCommand.addTarget { _ in .success }
    center.pauseCommand.isEnabled = true
    center.pauseCommand.addTarget { _ in .success }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = [
      MPMediaItemPropertyTitle: "iphone-mock 姿态",
      MPMediaItemPropertyArtist: "后台传输中",
    ]
    UIApplication.shared.beginReceivingRemoteControlEvents()
  }

  private func stopKeepAlive() {
    audioPlayer?.stop()
    audioEngine?.stop()
    audioPlayer = nil
    audioEngine = nil
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
  }
}

enum CompanionError: LocalizedError {
  case badURL
  case audio

  var errorDescription: String? {
    switch self {
    case .badURL:
      return "请粘贴棚页上的伴侣 URL（含 phone.html?room=）"
    case .audio:
      return "无法启动后台保活音频"
    }
  }
}

func parseCompanionURL(_ raw: String) throws -> (host: String, room: String) {
  let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
  guard let url = URL(string: trimmed), let hostName = url.host else { throw CompanionError.badURL }
  let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
  guard let room = items?.first(where: { $0.name == "room" })?.value, !room.isEmpty else {
    throw CompanionError.badURL
  }
  let port = url.port ?? (url.scheme == "http" ? 80 : 443)
  return ("\(hostName):\(port)", room)
}

/// Same as src/pose/deviceToQuat.ts — YXZ(β, α, −γ) ⊗ q1(−π/2 X).
func deviceToThreeQuat(alphaDeg: Double, betaDeg: Double, gammaDeg: Double) -> (x: Double, y: Double, z: Double, w: Double) {
  let alpha = alphaDeg * .pi / 180
  let beta = betaDeg * .pi / 180
  let gamma = gammaDeg * .pi / 180
  let qEuler = eulerYXZToQuat(x: beta, y: alpha, z: -gamma)
  let q1 = (x: -sqrt(0.5), y: 0.0, z: 0.0, w: sqrt(0.5))
  return multiply(qEuler, q1)
}

func eulerYXZToQuat(x: Double, y: Double, z: Double) -> (x: Double, y: Double, z: Double, w: Double) {
  let c1 = cos(x / 2), c2 = cos(y / 2), c3 = cos(z / 2)
  let s1 = sin(x / 2), s2 = sin(y / 2), s3 = sin(z / 2)
  return (
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 - s1 * s2 * c3,
    w: c1 * c2 * c3 + s1 * s2 * s3
  )
}

func multiply(
  _ a: (x: Double, y: Double, z: Double, w: Double),
  _ b: (x: Double, y: Double, z: Double, w: Double)
) -> (x: Double, y: Double, z: Double, w: Double) {
  (
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
  )
}

final class TrustLanDelegate: NSObject, URLSessionDelegate {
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

func isLanHost(_ host: String) -> Bool {
  let h = host.lowercased()
  if h == "localhost" || h == "127.0.0.1" || h == "::1" { return true }
  let parts = h.split(separator: ".").compactMap { Int($0) }
  guard parts.count == 4 else { return false }
  if parts[0] == 10 { return true }
  if parts[0] == 192 && parts[1] == 168 { return true }
  if parts[0] == 172, (16...31).contains(parts[1]) { return true }
  return false
}
