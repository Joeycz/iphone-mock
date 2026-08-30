# iphone-mock 原生伴侣

Safari 伴侣页一离开前台，iOS 就会停掉 `DeviceOrientationEvent`。要边用微信 / 任意 App 边转 3D 机模，把这个小 App 装到 iPhone 上：它在后台继续发 CoreMotion 姿态。

画面仍然走 USB 屏幕预览，本 App 只负责姿态。

## 安装

1. 用 USB 连上 iPhone，点「信任」
2. 打开 `IphoneMockCompanion.xcodeproj`
3. 顶部选你的 **Team**（Signing & Capabilities）
4. 目标选这台 iPhone，点 Run

第一次会要你在手机上信任开发者证书：设置 → 通用 → VPN 与设备管理。

## 使用

1. Mac 上 `npm run dev`，Chrome 打开摄影棚
2. 复制棚页上的伴侣 URL（`https://<LAN>:5173/phone.html?room=…`）
3. 在本 App 里粘贴，点 **连接并开始传姿态**
4. 允许本地网络
5. 棚里 `poseHz` 有读数后，即可切到任意 App
6. 回到电脑点 **校准**
7. 棚里 **打开 iPhone 屏幕预览** + **采集到 3D 屏幕**，选「iphone-mock 屏幕」窗口

不要从多任务上滑关掉本 App。控制中心锁屏没关系。

原生伴侣会顶掉 Safari 伴侣（同一房间只能一个 phone）。
