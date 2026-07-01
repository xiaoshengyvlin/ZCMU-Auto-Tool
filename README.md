# 🪄 ZCMU-Auto-Tool

> 📚 zcmu 图书馆自动抢座油猴脚本

[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Tampermonkey](https://img.shields.io/badge/Tampermonkey-✓-orange)](https://www.tampermonkey.net/)

## ✨ 功能

- 🔍 **查看空位** — 一键拉取房间所有座位，空闲 ✓ / 占用 ✗，按号排序
- ⏰ **定时抢座** — 设定时间 + 随机提前量，准时自动启动
- 🎯 **三道保险** — 首选 → 次选 → 备选，逐个尝试，不碰无关座位
- 🛡️ **安全锁** — 必须手动勾选才会提交预约，防误触
- 📡 **智能节奏** — 空位时快速抢，满座时慢速轮询
- 📋 **独立日志** — 左下角实时追踪，可随时显示/隐藏

## 📥 安装

> 需要先安装 [Tampermonkey](https://www.tampermonkey.net/) 浏览器扩展

[![安装脚本](https://img.shields.io/badge/点击安装-脚本-orange)](https://raw.githubusercontent.com/xiaoshengyvlin/ZCMU-Auto-Tool/main/zcmu-auto-book.user.js)

或手动复制 `zcmu-auto-book.user.js` 到 Tampermonkey 新建脚本中保存。

## 📖 使用

打开 https://libic.zcmu.edu.cn/h5/ 登录后，右侧「抢座」按钮打开面板。

| # | 操作 | 💡 |
|---|------|-----|
| 🏢 | 选择区域 | 自动加载，按校区+楼层分组 |
| 📅 | 选择日期 | 选区域后自动填充 |
| 🔎 | 点「获取可用座位」 | 全部列出，绿色空闲、红色占用 |
| 🎯 | 选首选 / 次选 / 备选 | 占用的也能选，一旦释放就抢 |
| 🕐 | 设开抢时间 + 提前量 | 留空 = 立即开始 |
| 🔒 | 勾选「允许自动预约」 | **必须勾，否则不会提交** |
| ▶️ | 点「开始抢座」 | 可以随时点「停止」 |

## ⚙️ 原理

脚本完全模拟网页行为：相同的请求头、参数格式和加密方式。仅在目标座位空闲时发送确认请求，其余时间低频轮询，不会对服务器造成额外压力。

## 📄 License

MIT © zako
