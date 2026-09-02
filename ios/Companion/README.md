# iphone-mock 原生伴侣

这个 App 负责在后台发送 CoreMotion 姿态，并通过 ReplayKit 广播 iPhone 整机屏幕。这样可以边用微信 / 任意 App，边让 Mac 上的 3D 机模实时跟随。

屏幕走局域网 H.264 流，不再依赖 Safari、USB、QuickTime 或 Chrome 窗口采集。

## 安装

1. 用 USB 连上 iPhone，点「信任」
2. 打开 `IphoneMockCompanion.xcodeproj`
3. 顶部选你的 **Team**（Signing & Capabilities）
4. 目标选这台 iPhone，点 Run

第一次会要你在手机上信任开发者证书：设置 → 通用 → VPN 与设备管理。

## 使用

1. Mac 上运行 `npm run dev`，Chrome 打开摄影棚
2. 在摄影棚的「连接 iPhone」面板显示二维码
3. 在本 App 点 **扫描摄影棚二维码**，扫描成功后会自动连接并开始传姿态
4. 允许本地网络；不需要在 Safari 打开二维码链接
5. App 连接成功后，在 App 内点击系统的 **屏幕广播**按钮，选择 `iphone-mock`
6. 棚里点击 **连接原生屏幕**，即可接收手机画面
7. 回到电脑点 **校准**，然后切到任意 App

系统广播开始后不要停止广播；不要从多任务上滑关掉本 App。控制中心锁屏取决于系统版本，若广播停止，重新开始即可。

原生伴侣会顶掉 Safari 伴侣（同一房间只能一个 phone）。
