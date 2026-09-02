import SwiftUI
import UIKit
import ReplayKit

struct BroadcastPickerView: UIViewRepresentable {
  let onRequest: (Bool) -> Void

  func makeUIView(context: Context) -> BroadcastPickerContainer {
    BroadcastPickerContainer(onRequest: onRequest)
  }

  func updateUIView(_ uiView: BroadcastPickerContainer, context: Context) {
    uiView.onRequest = onRequest
  }
}

final class BroadcastPickerContainer: UIView {
  private let visibleButton = UIButton(type: .system)
  private let systemPicker = RPSystemBroadcastPickerView(frame: .zero)
  var onRequest: (Bool) -> Void

  init(onRequest: @escaping (Bool) -> Void) {
    self.onRequest = onRequest
    super.init(frame: .zero)

    visibleButton.configuration = .filled()
    visibleButton.configuration?.title = "开始屏幕广播"
    visibleButton.configuration?.baseBackgroundColor = .systemBlue
    visibleButton.configuration?.baseForegroundColor = .white
    visibleButton.configuration?.cornerStyle = .medium
    visibleButton.addTarget(self, action: #selector(startBroadcast), for: .touchUpInside)

    systemPicker.preferredExtension = "dev.iphonemock.companion.broadcast"
    systemPicker.showsMicrophoneButton = false
    systemPicker.isUserInteractionEnabled = false
    systemPicker.alpha = 0.001
    addSubview(systemPicker)
    addSubview(visibleButton)
    accessibilityLabel = "开始屏幕广播"
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    systemPicker.frame = bounds
    visibleButton.frame = bounds
  }

  @objc private func startBroadcast() {
    UIImpactFeedbackGenerator(style: .light).impactOccurred()
    guard let button = systemButton(in: systemPicker) else {
      print("[broadcast-picker] system button missing")
      onRequest(false)
      return
    }
    print("[broadcast-picker] requesting system picker")
    onRequest(true)
    button.sendActions(for: .touchUpInside)
  }

  private func systemButton(in view: UIView) -> UIButton? {
    for subview in view.subviews {
      if let button = subview as? UIButton { return button }
      if let nested = systemButton(in: subview) { return nested }
    }
    return nil
  }
}

struct ContentView: View {
  @StateObject private var session = CompanionSession()
  @State private var urlText = ""
  @State private var showingScanner = false
  @State private var broadcastStatus: String?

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
            BroadcastPickerView { available in
              broadcastStatus = available
                ? "已请求系统广播选择器…"
                : "系统广播控件不可用，请重新安装 App。"
            }
              .frame(width: 160, height: 44)
          }
          if let broadcastStatus {
            Text(broadcastStatus)
              .font(.footnote)
              .foregroundStyle(broadcastStatus.hasPrefix("已请求") ? Color.secondary : Color.red)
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
