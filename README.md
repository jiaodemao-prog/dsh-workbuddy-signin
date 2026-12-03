# WorkBuddy 一键签到 · DSH 插件

在 DSH 里一键领取 WorkBuddy 的每日签到积分，两个入口共用同一份状态。

## 功能

- **输入框上方工具条**（`conversation.composer.dock`）的签到胶囊：点一下领取当天积分，结果显示在胶囊上。
- **左侧栏入口**（`sidebar.panellist` + `main` 页面）：看账号、剩余积分、今天到底签没签、连签几天，并在同一个页面直接领取。
- **读状态**：挂载时向 `dsh-connect-workbuddy` 的 `/plugins/dsh-connect-workbuddy/usage?region=cn` 读一次。胶囊显示 `签到领 100`（未签，数字是当天可领）、`已签到 · 连签 3 天`，或 `登录态读不到`。
- **领积分**：点击时 `POST /plugins/dsh-connect-workbuddy/checkin?region=cn`，把返回归纳成一句话：`已领 +100 · 连签 1 天`、`今天已签到 · 连签 1 天`，或失败原因；领完自动重读一次状态。
- **不碰凭据**：两个入口都只是同源调用上面两个路由，凭据、刷新、多账号都由 `dsh-connect-workbuddy` 处理；本插件不写任何文件、不发任何上游请求。

## 安装

从 [Releases](https://github.com/jiaodemao-prog/dsh-workbuddy-signin/releases) 下载最新的 `.tgz`：

**方式一：插件面板（推荐）**
DSH 左侧栏 → 插件 → 添加插件 → 选择 `dsh-workbuddy-signin-x.y.z.tgz`。

**方式二：命令行**
```powershell
dsh plugin add .\dsh-workbuddy-signin-x.y.z.tgz
```

安装后**重启 DSH**。

## 依赖与前提

需要 **dsh-connect-workbuddy** 已安装并启用，且它能读到 WorkBuddy 桌面端的登录态。没装时胶囊显示「未安装 WorkBuddy 插件」并禁用，页面给出同一条提示。

WorkBuddy 桌面端装在 `%LOCALAPPDATA%` / `%ProgramFiles%` 之外时（例如 `E:\AI桌面端\WorkBuddy`），`dsh-connect-workbuddy` 探测不到它的可执行文件，Windows 上加密的登录态就读不出来。两个入口每次挂载、以及在「登录态读不到」的状态下点击时，会先请求本插件的 Host 路由 `/plugins/dsh-workbuddy-signin/prepare`（仅 loopback）：把正在运行的 `WorkBuddy.exe` 路径交给 `WORKBUDDY_APP_EXECUTABLE`（只在未设置时写进程环境变量，不写盘），并清掉 `dsh-connect-workbuddy` 缓存的上一次「取不到密钥」结论，随后的读取与签到才会真正命中登录态。

## 环境要求

- DSH `>=0.2.2-rc.5 <0.3.0`
- 已安装并启用 `dsh-connect-workbuddy`

## 限制

- 只覆盖国内版（CN）的每日签到；国际版没有签到活动。
- 结果以 `dsh-connect-workbuddy` 的返回为准；本插件不重试、不改写上游结论。
- 登录态不可读时不会伪装成功：胶囊与页面都会显示「登录态读不到」并给出修复方向。
- 侧栏页面的「连签」来自上游字段；连续天数由 WorkBuddy 侧计算，本插件只做展示。

## License

[MIT](LICENSE)
