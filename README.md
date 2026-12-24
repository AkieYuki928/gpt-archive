# GPT Archive · 本地对话馆 0.2

面向 Windows x64 的离线阅读器。双击 GPTArchive.exe，用本机 Microsoft Edge 的应用窗口打开；程序不需要服务器或账号。网页层也能直接用新版 Edge 或 Chrome 打开 index.html。

## 从 0.1 升级

完整解压到一个新目录。第一次打开请重新导入原始 ZIP 一次，旧版缓存不含图片。相同 ID 和时间戳的对话会补齐图片。保留原始 ZIP。请勿将个人数据或背景图片放进源码仓库。

## 第一次使用

1. 将便携包完整解压到有写入权限的普通目录。保留 EXE 和旁边的 HTML、CSS、JS 文件。启动器未签名，若未启动，请用 Open-in-browser.cmd 或直接在新版 Edge 或 Chrome 中打开 index.html。两种启动方式的本地存储可能不同。
2. 点击「导入 ZIP」，或拖入一份或多份 ChatGPT 导出 ZIP 或 conversations.json。仅支持包含 mapping 的导出。相同对话 ID 只用更新时间更晚的记录替换，后来的导出中缺少的聊天会保留。
3. 用 Ctrl K 搜索标题和所有可读版本的正文。点左侧结果跳到对应版本及消息，点右侧问题跳转。选择框用于批量导出。
4. 「分支图谱」里每张卡片代表一个独立聊天。拖动空白处平移，滚轮缩放，点卡片回到阅读区。利用加减按钮收起或展开子树，或聚焦当前根对话。聊天内部的不同消息路径在阅读区上方切换。
5. 不勾选时导出当前聊天。批量选择后可在导出窗口调整顺序。每篇使用该聊天本次选中的版本。可选去重只省略与前文消息 ID、角色、正文均相同的连续开头，并记录引用来源。导出时间为 UTC。

## 阅读和外观

- 「原文」与「排版」切换。支持常用行内、行间 TeX 公式，使用本地 KaTeX 生成 MathML。未知命令保留原文。支持 Markdown 表格、粗体、标题、行内代码和代码块等常用格式。自定义交互图形会折叠为源码。
- 可定位到消息的图片直接展示。其余按导出文件库中的所属聊天归到文末。点击图片放大或保存。文件记录缺少原图时显示提示。只读 JSON 无法找回 ZIP 内的原图。单张图片上限 32 MiB，每个 ZIP 最多读取 384 MiB 图片，支持 PNG、JPEG、GIF、WebP。Markdown 导出仍是纯文本，不打包原图。
- 「外观」支持跟随系统、浅色、深色、自选主题色以及本地背景和可见度。背景将缩放压缩到本机浏览器存储，可以随时移除。

## 存储与边界

- EXE 启动 Edge 独立配置，档案位于同目录 data 下的 IndexedDB。直接打开网页会使用浏览器自己的存储，两者通常不互通。不要将 data、原始 ZIP 或导出文本提交到公开仓库。数据未加密，请保留原始导出作备份，清理浏览数据、更换路径或电脑可能需要重新导入。
- 应用没有上传接口，不执行聊天中的 HTML。保留 Markdown 源文。未还原非图片附件、模型内部记录或工具调用。导出内容可能含敏感信息，发送给其他 AI 前请检查。
- 跨聊天连线由创建顺序及至少两条一致的开头消息推测，来源标题用于打破平局。仍然并列时不连线。连线不能证明真实父子关系。
- 支持普通 ZIP 中的 conversations.json、conversations-数字.json 和 conversations_数字.json。单个压缩包的对话 JSON 解压合计上限 256 MiB，暂不支持 ZIP64、加密包。大档案导入或全量搜索时可能短暂卡顿。
- 暂无云端同步。当前采用 Edge 应用窗口和 IndexedDB，未采用 Tauri 或 SQLite。

## 从源码运行与验证

GitHub 仅存放源码。可直接打开 index.html。Windows 的 Visual Studio 开发者命令提示符可在 x64 环境运行下列命令生成启动器。

    cl /O2 /GS /utf-8 launcher.c kernel32.lib user32.lib shell32.lib shlwapi.lib /Fe:GPTArchive.exe /link /SUBSYSTEM:WINDOWS /ENTRY:WinMainCRTStartup

本次便携包在 Linux x86-64 上以 GCC、GNU binutils 和 Python 3 运行 sh build.sh 交叉构建。reloc.py 仅适用于此启动器和兼容的编译环境。运行 node test.js 执行合成测试，或用 Node 24 执行 node test.js <本地ZIP路径> 检查个人档案。请在本机运行，仓库不包含用户数据。

本版本已检查核心解析、真实导出统计、模拟界面交互和模拟 Windows API 下的启动参数。尚未在 Windows 实机验证窗口和持久化。
