import SwiftUI
import UIKit
import ReplayKit

struct BroadcastPickerView: UIViewRepresentable {
  func makeUIView(context: Context) -> BroadcastPickerContainer {
    BroadcastPickerContainer()
  }

  func updateUIView(_ uiView: BroadcastPickerContainer, context: Context) {}
}

final class BroadcastPickerContainer: UIView {
  private let visibleButton = UIButton(type: .system)
  private let systemPicker = RPSystemBroadcastPickerView(frame: .zero)

  override init(frame: CGRect) {
    super.init(frame: frame)

    visibleButton.configuration = .filled()
    visibleButton.configuration?.title = "开始屏幕广播"
    visibleButton.configuration?.baseBackgroundColor = .systemBlue
    visibleButton.configuration?.baseForegroundColor = .white
    visibleButton.configuration?.cornerStyle = .medium
    visibleButton.isUserInteractionEnabled = false
    addSubview(visibleButton)

    systemPicker.preferredExtension = "dev.iphonemock.companion.broadcast"
    systemPicker.showsMicrophoneButton = false
    // Keep Apple's picker as the interactive layer while exposing a stable visual affordance.
    systemPicker.alpha = 0.02
    addSubview(systemPicker)
    accessibilityLabel = "开始屏幕广播"
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    visibleButton.frame = bounds
    systemPicker.frame = bounds
  }
}

struct ContentView: View {
  @StateObject private var session = CompanionSession()
  @State private var urlText = ""
  @State private var showingScanner = false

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

        Button("扫描摄影棚二维码") {
          showingScanner = true
        }
        .buttonStyle(.bordered)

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

          HStack {
            Text("屏幕广播")
              .font(.headline)
            Spacer()
            BroadcastPickerView()
              .frame(width: 160, height: 44)
          }
          Text("点击按钮，在系统弹窗中选择 iphone-mock，然后即可把当前 App 画面传到摄影棚。")
            .font(.footnote)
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
      .sheet(isPresented: $showingScanner) {
        NavigationStack {
          QRScannerView { code in
            urlText = code
            showingScanner = false
            if !session.connected { session.connect(companionURL: code) }
          }
          .ignoresSafeArea()
          .navigationTitle("扫描连接码")
          .toolbar {
            ToolbarItem(placement: .cancellationAction) {
              Button("取消") { showingScanner = false }
            }
          }
        }
      }
    }
  }
}
