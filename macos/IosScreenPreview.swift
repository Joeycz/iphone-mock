import AppKit
import AVFoundation
import CoreMediaIO

/// USB iPhone *screen* (CoreMediaIO muxed), not Continuity Camera (front/rear webcam).
func allowScreenCaptureDevices() {
  var prop = CMIOObjectPropertyAddress(
    mSelector: CMIOObjectPropertySelector(kCMIOHardwarePropertyAllowScreenCaptureDevices),
    mScope: CMIOObjectPropertyScope(kCMIOObjectPropertyScopeGlobal),
    mElement: CMIOObjectPropertyElement(kCMIOObjectPropertyElementMain)
  )
  var allow: UInt32 = 1
  CMIOObjectSetPropertyData(
    CMIOObjectID(kCMIOObjectSystemObject),
    &prop,
    0,
    nil,
    UInt32(MemoryLayout.size(ofValue: allow)),
    &allow
  )
}

func isContinuityWebcam(_ device: AVCaptureDevice) -> Bool {
  if device.isContinuityCamera { return true }
  if device.deviceType == .continuityCamera { return true }
  return false
}

func isUsbIosScreen(_ device: AVCaptureDevice) -> Bool {
  if isContinuityWebcam(device) { return false }
  if device.hasMediaType(.muxed) { return true }
  let model = device.modelID.lowercased()
  return model.contains("ios device") || model.contains("ios screen")
}

func listCaptureDevices() -> [AVCaptureDevice] {
  let muxed = AVCaptureDevice.DiscoverySession(
    deviceTypes: [.external],
    mediaType: .muxed,
    position: .unspecified
  ).devices
  let video = AVCaptureDevice.DiscoverySession(
    deviceTypes: [.external],
    mediaType: .video,
    position: .unspecified
  ).devices
  var seen = Set<String>()
  var out: [AVCaptureDevice] = []
  for d in muxed + video where seen.insert(d.uniqueID).inserted {
    out.append(d)
  }
  return out
}

func findUsbIosScreen() -> AVCaptureDevice? {
  let devices = listCaptureDevices()
  if let muxed = devices.first(where: { $0.hasMediaType(.muxed) && !isContinuityWebcam($0) }) {
    return muxed
  }
  return devices.first(where: isUsbIosScreen)
}

func waitForUsbIosScreen(timeout: TimeInterval) -> AVCaptureDevice? {
  let deadline = Date().addingTimeInterval(timeout)
  while Date() < deadline {
    if let device = findUsbIosScreen() { return device }
    Thread.sleep(forTimeInterval: 0.25)
  }
  return findUsbIosScreen()
}

final class AppDelegate: NSObject, NSApplicationDelegate {
  private let window: NSWindow
  private let status: NSTextField
  private let session = AVCaptureSession()
  private var previewLayer: AVCaptureVideoPreviewLayer?
  private var currentId: String?

  override init() {
    let rect = NSRect(x: 80, y: 80, width: 390, height: 844)
    window = NSWindow(
      contentRect: rect,
      styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered,
      defer: false
    )
    window.title = "iphone-mock 屏幕 · 采集这个窗口"
    window.aspectRatio = NSSize(width: 9, height: 19.5)
    window.backgroundColor = .black

    status = NSTextField(wrappingLabelWithString: "正在寻找 USB 连接的 iPhone 屏幕…")
    status.textColor = .white
    status.alignment = .center
    status.drawsBackground = false
    status.isBezeled = false
    status.translatesAutoresizingMaskIntoConstraints = false

    super.init()

    let root = NSView(frame: rect)
    root.wantsLayer = true
    root.layer?.backgroundColor = NSColor.black.cgColor
    root.addSubview(status)
    NSLayoutConstraint.activate([
      status.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 16),
      status.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -16),
      status.centerYAnchor.constraint(equalTo: root.centerYAnchor),
    ])
    window.contentView = root
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(onDeviceChange),
      name: AVCaptureDevice.wasConnectedNotification,
      object: nil
    )
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(onDeviceChange),
      name: AVCaptureDevice.wasDisconnectedNotification,
      object: nil
    )
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      allowScreenCaptureDevices()
      if AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
        AVCaptureDevice.requestAccess(for: .video) { _ in
          self?.searchAndAttach()
        }
      } else {
        self?.searchAndAttach()
      }
    }
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
    true
  }

  @objc private func onDeviceChange() {
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      allowScreenCaptureDevices()
      self?.searchAndAttach()
    }
  }

  private func searchAndAttach() {
    allowScreenCaptureDevices()
    let device = waitForUsbIosScreen(timeout: 3.5)
    DispatchQueue.main.async { [weak self] in
      self?.attach(device)
    }
  }

  private func attach(_ device: AVCaptureDevice?) {
    if let device, device.uniqueID == currentId, session.isRunning { return }
    session.beginConfiguration()
    for input in session.inputs {
      session.removeInput(input)
    }
    session.commitConfiguration()
    previewLayer?.removeFromSuperlayer()
    previewLayer = nil
    currentId = nil

    guard let device else {
      let names = listCaptureDevices()
        .map { d in
          let kind = isContinuityWebcam(d) ? "连续互通相机" : d.modelID
          return "\(d.localizedName)（\(kind)）"
        }
        .joined(separator: "、")
      let found = names.isEmpty ? "系统里还没有外部视频设备。" : "目前只看到：\(names)。"
      status.stringValue = """
      没有找到 iPhone 的 USB 屏幕。\(found)

      看到的是你的脸 = 连续互通相机，不是屏幕。
      1. 用数据线连接 iPhone 并点「信任」
      2. 解锁手机
      3. 若下拉里只有摄像头：iPhone 设置 → 通用 → 隔空播放与连续互通 → 关掉「连续互通相机」，拔掉再插一次
      """
      status.isHidden = false
      return
    }

    do {
      let input = try AVCaptureDeviceInput(device: device)
      session.beginConfiguration()
      if session.canAddInput(input) {
        session.addInput(input)
      } else {
        session.commitConfiguration()
        status.stringValue = "无法打开 \(device.localizedName)。如果 QuickTime 正占用该设备，先关掉 QuickTime。"
        status.isHidden = false
        return
      }
      session.commitConfiguration()
    } catch {
      status.stringValue = "打开 \(device.localizedName) 失败：\(error.localizedDescription)"
      status.isHidden = false
      return
    }

    guard let root = window.contentView, let layerHost = root.layer else { return }
    let preview = AVCaptureVideoPreviewLayer(session: session)
    preview.videoGravity = .resizeAspect
    preview.frame = root.bounds
    preview.autoresizingMask = [.layerWidthSizable, .layerHeightSizable]
    layerHost.addSublayer(preview)
    previewLayer = preview
    currentId = device.uniqueID
    status.isHidden = true
    window.title = "iphone-mock 屏幕 · \(device.localizedName)"

    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      self?.session.startRunning()
    }
  }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
