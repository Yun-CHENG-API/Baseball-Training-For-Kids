# ⚾ 钻石棒球俱乐部 | Diamond Baseball Club (`v1.0.0`)

> **青少年每日棒球训练中心 & 球队成长记录 PWA**  
> **Youth Baseball Daily Training Hub & Team Growth Tracker PWA (U10 → U12+)**

[中文介绍](#中文介绍) · [English Introduction](#english-introduction)

---

## 中文介绍

### 项目简介

**钻石棒球俱乐部（Diamond Baseball Club）** 是一款专为青少年棒球小球员（及家长、教练、小队伙伴）打造的移动端优先 Progressive Web App（PWA，深度适配 iPhone 添加至主屏幕体验）。

它最初是为记录孩子的日常训练而生，现已演进为兼具**个人科学训练追踪**与**球队伙伴共同成长**的完整工具——既能沉淀长期的体格、能力值与动作变化，也能通过每次训练的照片墙和队友击掌，把“一个人的坚持”变成“一支队的回忆”。

### 核心功能

- **每日训练中心（Daily Training Hub）**
  - 棒球专项与体能每日任务打卡、连续训练天数（Streak）与每周训练量统计。
  - **打击练习计划器（Batting Practice Planner）**：按轮次安排挥棒训练并记录挥棒总数。
  - **护臂投球生成器（Pitching Drill Builder & Pitch Smart）**：内置青少年投球量与休臂保护监测，降低过度投球风险。
- **球员成长档案与能力评估（Player Profile & Growth）**
  - 支持球衣号码、惯用手、位置偏好、年龄组（U10/U12 等）与六维能力值（Contact / Power / Control / Fielding / Speed / Stamina）及 OVR 综合评分。
  - 按年龄段内置能力标准评估与多年成长快照曲线，直观看到每一次进步。
- **动作分析室（Form Lab）**
  - 记录挥棒与投球动作要点、训练复盘录像记录与常见问题纠偏清单。
- **球星动作拆解与球星卡（MLB Pro Breakdowns & Cards）**
  - 浏览球星动作拆解、收藏关注球星卡，并支持自定义添加喜爱的球星作为训练榜样。
- **棒球规则课堂（Rules Classroom & Quiz）**
  - 配合内野场地示意图与互动测验，用直观方式掌握青少年比赛常见规则。
- **球队与训练照片墙（Team Squad & Photo Moments）**
  - 通过专属邀请码创建或加入球队，查看队友每周训练动态、设定榜样队友并发送击掌鼓励。
  - 支持每次训练上传压缩照片并打标签（打击、投球、守备、体能、比赛），沉淀个人与球队的成长相册。
- **跨设备云同步与多备份（Cloud Sync & Backup）**
  - 基于 Google 账号登录与 Cloud Firestore 实时同步，不同手机登录同一账号即可保持数据一致。
  - 支持本地 JSON 导入/导出、iCloud 云盘快捷备份及 Microsoft OneDrive 备份扩展。

### 技术栈

- **前端**：React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion, Lucide React, `vite-plugin-pwa`
- **后端服务**：Express + TypeScript (`server.ts`)
- **认证与数据库**：Firebase Authentication (Google Sign-In) & Cloud Firestore（含严格的分层安全规则 `firestore.rules`）

### 本地运行

```bash
# 1. 安装依赖
npm install

# 2. 复制环境变量模板并按需填写
cp .env.example .env

# 3. 启动本地开发服务器（默认端口 3000）
npm run dev

# 4. 类型检查与生产构建
npm run lint
npm run build
```

> **提示**：如需连接自己的 Firebase 项目，请替换根目录下的 `firebase-applet-config.json` 并部署 `firestore.rules`。

---

## English Introduction

### Overview

**Diamond Baseball Club (`Baseball-Training-For-Kids`)** is a mobile-first Progressive Web App (PWA) designed for youth baseball players (U10 → U12+), parents, and junior club teams—tailored for an app-like iOS Home Screen experience.

Built to make daily baseball training structured, safe, and motivating, it combines personal skill tracking with squad camaraderie so young athletes can measure their growth over seasons and share training photo memories with teammates.

### Key Features

- **Daily Training Hub**
  - Daily baseball and conditioning drill checklists, true streak tracking, and weekly volume summaries.
  - **Batting Practice Planner**: Structured hitting rounds and swing volume logging.
  - **Pitching Drill Builder & Arm Care (Pitch Smart)**: Youth pitch-count tracking and rest-day guidance to protect growing arms.
- **Player Profile & Progression**
  - Customizable player card (jersey number, positions, bats/throws, age group, height) with 6-tool ratings (`Contact`, `Power`, `Control`, `Fielding`, `Speed`, `Stamina`), OVR calculation, age-standard assessments, and multi-season stat snapshots.
- **Form Lab**
  - Swing and pitching mechanics breakdown logs, coaching cues, and recorded session tracking.
- **Pro Mechanics & MLB Star Cards**
  - Curated pro mechanics studies, collectible star cards, followed stars, and custom role-model cards.
- **Interactive Rules Classroom**
  - Visual infield diagram illustrations paired with bite-sized baseball rule quizzes.
- **Team Squad & Training Photo Wall**
  - Create or join a squad with an invite code, view teammates' weekly training progress, set a teammate role model, and send cheers/high-fives.
  - Upload compressed training photos tagged by session type (batting, pitching, fielding, conditioning, game) to build a visual timeline of progress.
- **Cross-Device Cloud Sync & Backups**
  - Google Sign-In + Cloud Firestore real-time synchronization across phones and tablets with strict owner-isolated security rules.
  - JSON export/import backup, iCloud Drive quick export, and optional Microsoft OneDrive sync.

### Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion, Lucide React, `vite-plugin-pwa`
- **Server**: Express + TypeScript (`server.ts`)
- **Auth & Database**: Firebase Authentication (Google Sign-In) & Cloud Firestore (`firestore.rules`)

### Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (optional integrations)
cp .env.example .env

# 3. Run the development server (port 3000)
npm run dev

# 4. Type-check & build for production
npm run lint
npm run build
```

> **Note**: To connect your own Firebase project, update `firebase-applet-config.json` with your project credentials and deploy `firestore.rules`.

---

## 版本 | Release

- **`v1.0.0`** — Initial public release featuring personal training hub, arm-care pitch tracker, player ratings, MLB star breakdowns, training photo wall, team squad collaboration, and cross-device Firestore sync.

## 开源协议 | License

Licensed under the [MIT License](./LICENSE).
