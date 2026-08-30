import SwiftUI
import UIKit

struct ContentView: View {
  @StateObject private var session = CompanionSession()
  @State private var urlText = ""

  var body: some View {
    NavigationStack {
      VStack(alignment: .leading, spacing: 16) {
        Text("把摄影棚里的伴侣 URL 贴进来。连上之后就可以离开本 App，去打开任意页面；3D 机模继续跟手。")
          .font(.body)

        TextField("https://192.168.…:5173/phone.html?room=…", text: $urlText, axis: .vertical)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()
          .keyboardType(.URL)
          .textFieldStyle(.roundedBorder)
          .lineLimit(3...6)

        Button(session.connected ? "断开" : "连接并开始传姿态") {
          if session.connected {
            session.disconnect()
          } else {
            session.connect(companionURL: urlText)
          }
        }
        .buttonStyle(.borderedProminent)
        .disabled(urlText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !session.connected)

        Text(session.status)
          .font(.headline)

        if session.connected {
          Text("姿态 \(session.poseHz) Hz")
            .font(.title2.monospacedDigit())
          Text("现在可以切到任意 App。不要从多任务上滑关掉本 App。回到电脑点校准。")
            .foregroundStyle(.secondary)
        }

        if let err = session.lastError {
          Text(err)
            .foregroundStyle(.red)
        }

        Spacer()
      }
      .padding()
      .navigationTitle("iphone-mock")
      .onAppear {
        UIApplication.shared.isIdleTimerDisabled = true
        if urlText.isEmpty, let clip = UIPasteboard.general.string, clip.contains("phone.html") {
          urlText = clip.trimmingCharacters(in: .whitespacesAndNewlines)
        }
      }
      .onDisappear {
        UIApplication.shared.isIdleTimerDisabled = false
      }
    }
  }
}
