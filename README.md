# Cookie Profile Switcher（多账号 Cookie 管理器）

为同一个网站保存多份 Cookie 配置，一键切换不同账号的登录态。适用于需要在同一浏览器里维护多个账号的普通用户，也适合授权范围内的安全测试。

基于 [Cookie Profile Switcher](https://addons.mozilla.org/zh-CN/firefox/addon/cookieprofileswitcher/) 1.3.4（原作者 emerysteele，CC BY 4.0）重写交互与切换逻辑。

## 功能

- **同一网站多份 Cookie 配置**：为每个站点保存任意数量的账号会话
- **一键切换**：点“切换”自动替换 Cookie 并刷新页面
- **账号名显示**：配置列表直接显示该配置保存的账号名（如 `咸鱼3 · 14 条`）
- **实时状态识别**：自动识别浏览器当前登录的账号属于哪份配置；未保存的新会话会明确提示
- **登录态保护**：切号或登出不会覆盖已保存的配置；只有确认同一账号的 Token 刷新才会更新配置
- **清空本地 Cookie（不通知网站）**：换号专用，避免点网站“退出登录”导致服务端会话失效
- **数据备份**：设置页支持导入/导出 JSON 配置

## 安装

### 方式一：临时加载（开发/自用）

1. 下载本仓库（Code → Download ZIP）并解压
2. Firefox 地址栏打开 `about:debugging#/runtime/this-firefox`
3. 点 **“临时加载附加组件…”**，选择解压目录里的 `manifest.json`
4. 工具栏出现 Cookie 图标即可使用

> 临时加载的扩展在 Firefox 重启后失效，需要重新加载。

### 方式二：XPI 包

从 [Releases](../../releases) 下载 `cookie-profile-switcher.xpi`，在 `about:debugging` 中临时加载该文件。

> 修改版未经过 Mozilla 签名，正式版 Firefox 不允许永久安装未签名扩展。如需长期使用，可自行用 Firefox Developer Edition / Nightly 并开启 `xpinstall.signatures.required = false`，或提交 [AMO](https://addons.mozilla.org/developers/) 签名。

## 使用

1. 打开目标网站并登录账号 A
2. 点击工具栏 Cookie 图标 → 输入配置名（如 `账号A`）→ **保存当前**
3. 点 **“清空本地 Cookie（不通知网站）”**（不要点网站的“退出登录”）
4. 登录账号 B → 保存为 `账号B`
5. 以后点对应配置的 **切换** 即可来回换号

### 为什么不要点网站的“退出登录”

大多数网站退出登录时会**通知服务器作废当前会话令牌**，之后即使把旧 Cookie 写回去也会失效。本插件的“清空本地 Cookie”只删除浏览器本地数据，不通知服务器，因此已保存的登录态始终有效。

## 说明

- 权限仅使用 `cookies`、`tabs`、`storage` 及 http/https 站点访问，不上传任何数据
- 数据全部保存在浏览器扩展本地存储中
- 不同网站的登录态实现不同：本插件只替换 Cookie。若某站点把登录态存在 localStorage / IndexedDB，Cookie 切换对其无效

## 许可

原项目基于 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。本修改版同样遵循 CC BY 4.0，保留原作者署名。

## 重复配置

插件会自动识别**同一账号被保存了多次**的配置，并在列表里标红“重复”。

- **保存时会先检查**：如果当前登录的账号已经存过，会提示“已保存为配置 X，是否覆盖更新”，避免重复创建
- **列表里会出现“清理重复配置”按钮**：一键删除多余副本，每个账号只保留 Cookie 最全的一份，不影响当前登录

如果两份配置是同一账号但你想都保留（例如同一账号的不同登录设备），点“取消”跳过清理即可。
