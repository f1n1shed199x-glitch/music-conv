# 乐碟珍藏 (LeDie Archive)

面向长辈的大字体、高对比度典雅灰阶无损光盘转存与全网搜歌工具。核心功能（光盘转码、专辑元数据匹配、全网音轨搜索、本地歌词模糊匹配、以及浏览器内 FLAC / WAV / 320k MP3 无损转换）全部运行在前端浏览器中，无需后端服务器或 FFmpeg，可直接推送到 GitHub 并部署到 Cloudflare Pages。

## 部署到 Cloudflare Pages

1. 将本仓库推送到您的 GitHub。
2. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**，选择本仓库。
3. 构建设置填写：
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. 点击 **Save and Deploy** 即可完成部署。

### 关于 `functions/` 目录（自动生效，零配置）

仓库中的 `functions/api/music/[[path]].ts` 会被 Cloudflare Pages 自动识别为轻量边缘函数，仅用于两项极小的跨域辅助：
- `/api/music/lyrics`：补充扩展曲库的在线歌词模糊查询（内置经典曲库已完全运行在前端，即使不启用边缘函数也能正常使用）。
- `/api/music/audio-proxy`：当极少数第三方音频源未开放浏览器跨域时作为备用下载通道（绝大多数曲目均由浏览器直连下载并在本地完成 FLAC/WAV/MP3 转码）。
