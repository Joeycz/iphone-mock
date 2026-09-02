import Foundation

let iphoneMockAppGroup = "group.dev.iphonemock"

struct CompanionEndpoint {
  let host: String
  let room: String

  var screenURL: URL? {
    var components = URLComponents()
    components.scheme = "wss"
    let parts = host.split(separator: ":", maxSplits: 1).map(String.init)
    components.host = parts.first
    if parts.count > 1, let port = Int(parts[1]) {
      components.port = port
    }
    components.path = "/screen"
    components.queryItems = [
      URLQueryItem(name: "role", value: "phone"),
      URLQueryItem(name: "room", value: room),
      URLQueryItem(name: "force", value: "1"),
    ]
    return components.url
  }
}

func saveCompanionEndpoint(host: String, room: String) {
  guard let defaults = UserDefaults(suiteName: iphoneMockAppGroup) else { return }
  defaults.set(host, forKey: "host")
  defaults.set(room, forKey: "room")
  defaults.synchronize()
}

func loadCompanionEndpoint() -> CompanionEndpoint? {
  guard let defaults = UserDefaults(suiteName: iphoneMockAppGroup),
        let host = defaults.string(forKey: "host"),
        let room = defaults.string(forKey: "room"),
        !host.isEmpty,
        !room.isEmpty
  else { return nil }
  return CompanionEndpoint(host: host, room: room)
}
