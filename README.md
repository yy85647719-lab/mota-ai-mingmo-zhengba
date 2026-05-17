# 墨塔AI 明末争霸版

墨塔AI 明末争霸版是一个本地桌面写作工作台，面向明末历史争霸题材的长篇小说创作。它把“想法整理、上下文校验、正文创作”拆成三个角色协同工作，让作者可以在真实改稿循环里反复讨论、试写、修订，直到确认满意再归档。

本项目是 Electron + React + TypeScript 桌面应用。运行数据默认保存在用户本机，模型调用只会发送到用户在应用内配置的模型服务。

## 核心角色

- 诸葛军师：把作者的自然语言想法整理成可执行的章节 brief。
- 蒋长史：自动维护案牍、上下文、事实卡和处理状态，负责把长期记忆整理给写作流程使用。
- 关将军：顶级明代历史小说家式的写作角色，可以讨论、试写、扩写、改写、润色，也可以在作者确认后输出替换正文。

## 功能特性

- 三栏桌面写作界面：军师、将军、长史各司其职。
- 本地项目工作区和章节状态恢复。
- 明末历史、制度、战争、人物关系等上下文资料库。
- OpenAI-compatible 模型接口，可配置 base URL、模型和 API Key。
- 关将军支持真实创作流程中的反复对话与修稿。
- 蒋长史默认自动判断上下文和工作状态，减少用户手动选择。
- Windows 安装向导包和便携版打包脚本。

## 技术栈

- Electron
- Electron Vite
- React
- TypeScript
- lucide-react
- electron-builder

## 目录结构

```text
src/
  main/                 Electron 主进程、模型调用、本地工作区
  preload/              安全 IPC 桥接
  renderer/             React 界面
wending-common/         共享世界观、协议、资料库与写作规则
wending-zhuge-junshi/   诸葛军师角色设定
wending-jiang-zhangshi/ 蒋长史角色设定
wending-guan-jiangjun/  关将军角色设定
scripts/                导入、验证和打包脚本
```

## 本地开发

安装依赖：

```powershell
npm install
```

启动开发版：

```powershell
npm run dev
```

构建检查：

```powershell
npm run build
```

完整验证：

```powershell
npm run verify
```

## 模型配置

应用支持 OpenAI-compatible 接口。API Key 可以在应用设置中配置，也可以通过名为 `OPENAI_API_KEY` 的环境变量提供。

不要把 `.env`、API Key、用户工作区数据或生成后的安装包提交到仓库。

## 打包

生成 Windows 安装向导：

```powershell
npm run dist:installer
```

生成 Windows 便携版：

```powershell
npm run dist:portable
```

打包产物会输出到 `release/`，该目录不会提交到 GitHub。

## 开源协议

本项目使用 MIT License。
