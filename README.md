# iphone-mock

局域网真机陀螺仪驱动的 3D iPhone 产品演示棚。

在 Mac 浏览器里渲染一台程序化的现代直板机：同一局域网内 iPhone 原生 App 负责姿态和屏幕广播，把**手机上正在看的任意页面**贴到 3D 屏幕上，再把 1920×1080 画布录成片子。

当前 hero 机模为 **iPhone 17 Pro Max · Cosmic Orange**：使用本地 GLB 网格和内嵌 PBR 材质，动态屏幕仍由摄影棚 Shader 驱动；不是 Apple 官方 CAD 或授权模型。规格参考 [Apple Technical Specifications](https://www.apple.com/iphone-17-pro/specs/)，模型署名见 [`public/models/iphone-17-pro-max/ATTRIBUTION.txt`](public/models/iphone-17-pro-max/ATTRIBUTION.txt)。

- 无账号、无云中继、无遥测
- 产品形态就是 `npm run dev`
- 不是 Rotato / OpenMock 那种关键帧广告工具，也不是官方 Apple 模型

灵感来自 [@yyyole 的演示](https://x.com/yyyole/status/2092934131391013371)。完整约束见 [docs/技术方案.md](docs/技术方案.md)。

本项目与 Apple Inc. **无任何附属或授权关系**。机模是通用直板外观，仅供本地产品演示。

## 需要什么

- macOS（摄影棚跑在 Mac 上）
- Node.js 22+
- [mkcert](https://github.com/FiloSottile/mkcert)（iOS 陀螺仪要求受信任的 HTTPS）
- 电脑用 **Chrome** 打开摄影棚
- iPhone 用 **Safari** 打开伴侣页（同一局域网）

推荐网络：家里 LAN，或 **Mac 开热点、iPhone 加入**。不要用「iPhone 热点 + Mac 加入」（方向反了，iOS 经常访问不到作为客户端的 Mac）。

## 快速开始

```bash
brew install mkcert nss
mkcert -install

git clone git@github.com:Joeycz/iphone-mock.git
cd iphone-mock
npm install
npm run dev
```

会做两件事：

1. 用本机 LAN IP 签发证书（写入 gitignore 的 `.certs/`）
2. 启动 HTTPS 摄影棚 `:5173` 和 HTTP 证书分发站 `:5174`

Chrome 打开控制台打印的 LAN 地址，例如 `https://192.168.x.x:5173/`。不要用 `localhost` 给手机扫。

## 配对真机

原生 App 主路径会对局域网连接做专用信任处理，不需要在 iPhone 上打开 Safari 或安装 CA；如果使用旧的 Safari 伴侣页，仍需按下方 CA 向导安装证书。

1. 在原生 iphone-mock App 中扫描棚页的 **连接二维码**，不需要打开 Safari
2. 用原生 App 扫描后会自动连接并开始传姿态，允许本地网络
3. 按你想要的起始握持拿好手机，回到电脑点 **校准**

只有使用旧的 Safari 伴侣页时，才需要扫描 CA 二维码、安装 `mkcert-rootCA.cer` 并打开完全信任。

竖持连上并不会自动变成「正面英雄姿」。绝对地磁零点没有产品意义，必须手动校准。

点过「我已装过 CA」之后，向导会收起。刷新棚页面会复用同一个房间，不必立刻重扫。

## 演示手机上的任意页面

画面和姿态是两条独立通道。原生 App 连接后，可以在其他 App 中使用手机，姿态和屏幕仍会继续传输。

### 画面（原生 App 屏幕广播）

原生 App 屏幕广播：

1. 在原生 App 中点击系统 **屏幕广播**按钮，选择 `iphone-mock`
2. 在棚里点 **连接原生屏幕**
3. 原生 App 会把当前 iPhone 屏幕通过局域网传到棚里
4. 若画面方向或裁切不正确，在棚里的高级设置调整 `Cover / Contain / uvRect`

旧版 USB / QuickTime 采集仍保留在棚里的「USB 兼容采集」中。

### 姿态（3D 机模跟着转）

- **任意 App**：用 Xcode 打开 [`ios/Companion`](ios/Companion/README.md)，装到 iPhone，扫描棚页二维码连接。启动屏幕广播后即可切到微信等任意页面。最后在棚里点 **校准**。

## 摄影棚里能做什么

| 能力 | 说明 |
| --- | --- |
| 姿态 | 真机跟随；滑条可本地调试。`校准` / `重置姿态` / `清除校准` |
| 机位 | front / threeQuarter / lowAngle，只转相机，不改机模四元数 |
| 屏幕 | **任意真机页面**（原生 App 屏幕广播）；也可贴截图、视频、demo canvas；USB 为兼容回退 |
| 录制 | 1080p30，优先 `mp4/avc1`（QuickTime 能播），否则 WebM |

录制时 **不要把棚标签切到后台**。状态栏、Home Indicator、安全区不会烧进片子。

`?debug=1` 打开机身轴向 gizmo。

## 脚本

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 产品入口：签证书 + Vite HTTPS + WebSocket |
| `npm run certs` | 只重新签发（换网段 / 换 IP 后要跑） |
| `npm run mirror` | 打开 USB iPhone **屏幕**预览（不是连续互通相机） |
| `npm test` | vitest |
| `npm run build` | 生产构建（不需要 mkcert） |
| `npm run preview` | 预览构建结果，同样挂信令 |
| `npm run serve` | `dist/` + HTTPS + WS，无 HMR |

原生伴侣（任意 App 时的姿态）：Xcode 打开 `ios/Companion`，见 [ios/Companion/README.md](ios/Companion/README.md)。

换了 Wi-Fi 或 IP 变了：再跑一次 `npm run certs`，硬刷新棚页面，必要时重装 CA。

## 常见问题

**陀螺仪权限弹不出来 / 一直 denied**  
页面必须是受信任的 HTTPS。点了「继续访问」的自签证书不够。走上面的 CA 安装，并打开完全信任。不要用 `http://` 伴侣页。

**二维码打不开 / 连不上**  
确认扫的是 LAN IP，不是 `localhost`。检查：iOS 14+ 本地网络权限、Mac 防火墙是否拦了 Node、iCloud 专用代理 / VPN、访客网 AP 隔离。

**CA 页打不开 (`:5174`)**  
看棚里的诊断条。端口被占时 Vite 会因 `strictPort` 直接失败，避免偷走 `:5174`。

**机模朝向反了 / 一开场趴着**  
先点校准。左右反了用调试面板的 `invertGamma`，不要给模型 `scale.x = -1`。

**点「打开 iPhone 屏幕预览」失败 / 报 osascript**  
首次会编译一个小预览 App，并可能弹出「相机」权限（USB 屏幕走采集设备接口）。允许它。若退回 QuickTime：打开 **系统设置 → 隐私与安全性 → 自动化**，允许终端控制 QuickTime Player。

**预览 / QuickTime 里是我的脸，不是手机界面**  
那是 **连续互通相机**（摄像头），不是 USB 屏幕。关掉 iPhone **设置 → 通用 → 隔空播放与连续互通 → 连续互通相机**，拔掉再插数据线，重新打开预览。窗口标题应是「iphone-mock 屏幕」。

**片子 QuickTime 打不开**  
当前浏览器若没录成 `mp4/avc1`，会回退 WebM，用 Chrome 或 VLC 打开。

**公司电脑装不了 mkcert**  
这不是主路径。本机仍跑 `npm run dev`，另开 Cloudflare Tunnel 把 `:5173` 暴露成公网 HTTPS，用隧道 URL 打开伴侣页。用完关掉。详见技术方案附录 A。

## 架构（一句话）

```
iPhone Safari  --姿态 WebSocket-->  Mac Chrome 3D 棚  --MediaRecorder-->  mp4/webm
                 DeviceOrientation     Three.js 机模 + 屏幕贴图
```

姿态在手机端转成四元数（YXZ + 绕 X −90°，不含屏幕方向角），棚端只做手动校准和 slerp。细节、公式和验收剧本在 [docs/技术方案.md](docs/技术方案.md)。

## License

[MIT](LICENSE)。HDR（Poly Haven `studio_small_03`）为 CC0。
