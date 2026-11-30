# 乐碟珍藏 (LeDie Archive)

面向长辈的大字体、高对比度典雅灰阶无损光盘转存与全网搜歌工具。同时支持 **Cloudflare Pages 网页版** 与 **Windows 桌面便携版（`.exe`，支持直接读取光驱 `.cda` 音乐光盘，无需额外翻录）**。

---

## 一、获取 Windows 桌面版（直接读取光驱 CD）

### 方式 1：免环境，通过 GitHub 自动打包下载 `.exe`（推荐）
1. 将完整代码推送到你的 GitHub 仓库（确保包含 `.github/workflows/build-windows-exe.yml` 与 `desktop/` 目录）。
2. 打开你的 GitHub 仓库页面，点击顶部 **`Actions`** 标签页。
3. 在左侧选择 **`Build Windows Desktop App (.exe)`**，等待自动构建完成（也可点右侧 **`Run workflow`** 手动触发，约需 2 分钟）。
4. 点进构建记录，在底部的 **Artifacts** 区域点击下载 **`LeDie-Archive-Windows-Desktop-EXE`** 压缩包并解压，即可得到免安装的 **`LeDie-Archive-Windows-Portable.exe`**。
5. 将它放到长辈的 Windows 电脑桌面上，双击即可直接运行使用。

### 方式 2：在自己 Windows 电脑本地打包
需要提前安装 Node.js 20+：
```bash
npm install
npm run build
cd desktop
npm install
npm run dist:win
```
打包完成后在 `desktop/release/LeDie-Archive-Windows-Portable.exe` 找到可执行文件。

---

## 二、部署网页版到 Cloudflare Pages

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**，选择本仓库。
2. 构建设置：
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - **Environment variables**: `NODE_VERSION = 22`
3. 仓库内的 `functions/api/music/[[path]].ts` 会自动部署为边缘函数，国内免代理也可搜歌与试听，所有 FLAC / WAV / MP3 转换均在浏览器本地完成。
