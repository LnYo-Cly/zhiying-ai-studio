# 知影 · AI 创作工作台

> "知你所想"的个人 AI 影视 / 短剧 / 漫剧创作工作台。
> 立项中 —— 当前里程碑:**m1 一致性垂直切片**。

## 这是什么
不愿被生态绑死的**独立 / 半专业创作者**的中立 AI 创作工作站:存一份资产(角色 / 场景 / 世界书),系统自动翻译成各视频模型的参考格式、守住跨镜一致性、跑完枯燥的生成流水线;**模型任选、资产私有、不绑平台**。

完整设计见 [`docs/project-context/`](docs/project-context/README.md)(读完即可派工)。

## 仓库结构
```
zhiying/
├── docs/project-context/   设计上下文包(七层;先读 README.md)
│   ├── 00-goal-boundary.md     北极星 / Done / 非目标
│   ├── 10-foundation/          领域模型 / 架构
│   ├── 30-roadmap/             decision-log + m1 里程碑
│   └── 90-evidence/            竞品 / 模型能力 / 生产耗时模型
├── web/                    前端 Next.js + shadcn/ui
└── backend/                Java 17 + Spring Boot 3 + PostgreSQL/Flyway + MyBatis-Plus + ai4j
```

## 快速跑前端
```bash
cd web
npm run dev      # http://localhost:3000
```

## 快速跑后端
```powershell
cd backend
mvn test
mvn spring-boot:run
```

## 技术栈
- 后端:Java 17 + Maven + Spring Boot 3 + [ai4j](https://github.com/LnYo-Cly/ai4j)(`io.github.lnyo-cly:ai4j`)
- 前端:Next.js + TypeScript + Tailwind v4 + shadcn/ui
- 视频生成:由 ai4j VideoService 统一接入 provider；Chatfire/OpenAI 兼容 `/v1/videos` 只是 ai4j 的配置端点

## 配置
复制 `.env.example` 为 `.env` 填 chatfire key(`.env` 已 gitignore,不会提交)。
