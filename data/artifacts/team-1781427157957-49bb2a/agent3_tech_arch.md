# 面向中学生的AI数学解题与错题复盘学习助手｜技术架构设计

## 1. 架构目标

本技术架构面向初一至初三学生在移动端与网页端使用，核心目标是：

1. 支持拍照 / 输入数学题后的识别、解析、知识点定位、错因诊断、变式练习生成。
2. 支持错题本、复盘报告、学习轨迹等数据长期沉淀。
3. 支持弱网、移动端轻量化、跨端访问与数据同步。
4. 支持大模型能力可控调用，兼顾准确性、成本、延迟与安全边界。
5. 支持运营、内容、模型配置、题库与用户学习数据的后台管理。

---

## 2. 总体技术架构

### 2.1 分层架构

```text
学生端 Web / App / 小程序
        │
        ▼
API Gateway / BFF 层
        │
        ├── 用户与权限服务
        ├── 题目识别服务 OCR
        ├── 解题编排服务 Solver Orchestrator
        ├── 大模型调用服务 LLM Gateway
        ├── 知识点与题库服务
        ├── 错题本服务
        ├── 学习报告服务
        ├── 同步与缓存服务
        └── 消息 / 任务队列
        │
        ▼
数据层：PostgreSQL / Redis / Object Storage / Vector DB / Search Engine
        │
        ▼
后台控制台 Admin Console
```

### 2.2 核心模块对应关系

| 模块 | 主要职责 | 推荐技术 |
|---|---|---|
| 云端后台控制台 | 用户管理、题库管理、知识点配置、模型策略、质量审核、数据看板 | React / Vue + NestJS / Spring Boot |
| 学生本地端执行器 | 拍照、OCR预处理、题目输入、缓存、错题查看、轻量推理结果渲染 | Flutter / React Native / Taro / PWA |
| 大模型智能调用逻辑 | 模型路由、Prompt编排、RAG检索、答案校验、多模型兜底 | LLM Gateway + Python / Node 服务 |
| 用户学习数据存储 | 用户、题目、错题、知识点、复盘记录、行为日志 | PostgreSQL + Redis + Object Storage |
| 错题同步与缓存 | 本地错题缓存、增量同步、冲突处理、离线可读 | SQLite / IndexedDB + Redis + Sync API |

---

## 3. 技术选型建议

### 3.1 前端学生端

| 场景 | 推荐方案 | 说明 |
|---|---|---|
| 移动 App | Flutter 或 React Native | 统一 iOS / Android，适合拍照、离线缓存、流式答案展示 |
| Web 端 | React / Vue + PWA | 支持电脑端刷题、报告查看、轻量缓存 |
| 小程序端 | Taro / uni-app | 便于低门槛访问，但复杂缓存和后台任务能力有限 |

建议优先：

```text
MVP：React Web/PWA + 移动端 H5
规模化：Flutter App + Web 管理端
```

### 3.2 后端服务

| 服务类型 | 推荐技术 |
|---|---|
| API 服务 | NestJS / Spring Boot / FastAPI |
| AI 编排服务 | Python FastAPI，便于接入 OCR、RAG、模型评测 |
| 异步任务 | Celery / BullMQ / Kafka / RabbitMQ |
| 实时返回 | SSE / WebSocket |
| 鉴权 | JWT + Refresh Token + 设备标识 |

### 3.3 数据存储

| 数据类型 | 推荐存储 |
|---|---|
| 用户、错题、学习记录 | PostgreSQL / MySQL |
| 热点数据、会话状态、限流 | Redis |
| 图片、OCR 原图、解析附件 | OSS / S3 / COS |
| 知识点向量、题目语义检索 | Milvus / pgvector / Elasticsearch Vector |
| 行为日志、埋点 | ClickHouse / BigQuery / Elasticsearch |
| 本地缓存 | SQLite / IndexedDB |

---

## 4. 五大核心模块设计

## 4.1 云端后台控制台

### 4.1.1 主要功能

1. 用户管理
   - 学生账号查询
   - 学习数据概览
   - 异常账号处理

2. 题库与知识点管理
   - 初中数学知识点树维护
   - 教材版本、年级、章节、难度标签配置
   - 标准题、变式题、例题维护

3. AI 策略配置
   - 模型选择策略
   - Prompt 模板管理
   - 解题步骤格式配置
   - 答案校验规则配置
   - 模型降级与熔断策略

4. 质量审核
   - 高风险解析记录抽样
   - 用户反馈题目回流
   - 错解标记与人工修正
   - 模型输出质量统计

5. 数据看板
   - 活跃用户数
   - 拍题次数
   - 解题成功率
   - OCR 成功率
   - 模型平均延迟
   - 错题复盘完成率

### 4.1.2 后台模块结构

```text
Admin Console
├── User Management
├── Question Bank Management
├── Knowledge Graph Management
├── Prompt & Model Config
├── AI Quality Review
├── Sync Monitor
├── Report Analytics
└── System Settings
```

### 4.1.3 后台关键接口

| 接口 | 方法 | 说明 |
|---|---|---|
| /admin/users | GET | 查询用户列表 |
| /admin/questions | GET/POST/PUT | 管理标准题库 |
| /admin/knowledge-points | GET/POST/PUT | 管理知识点树 |
| /admin/prompts | GET/POST/PUT | 管理 Prompt 模板 |
| /admin/model-strategies | GET/PUT | 配置模型调用策略 |
| /admin/ai-reviews | GET/POST | 查看与处理 AI 输出审核记录 |
| /admin/metrics/ai | GET | 查看模型服务指标 |

---

## 4.2 学生本地端执行器

学生本地端执行器是运行在移动端 / Web 端的轻量客户端，负责输入采集、结果展示、本地缓存、离线错题查看与同步触发。

### 4.2.1 主要职责

1. 输入采集
   - 拍照上传
   - 手动输入题目
   - 图片裁剪、压缩、旋转校正

2. 请求调度
   - 调用 OCR 接口
   - 调用解题接口
   - 接收流式解析结果

3. 本地缓存
   - 最近题目
   - 错题本摘要
   - 未同步操作队列
   - 学习报告离线快照

4. 状态管理
   - 网络状态检测
   - 登录状态维护
   - 同步状态提示
   - 失败重试

5. 轻量化展示
   - 分步解题结果渲染
   - LaTeX / MathJax 数学公式渲染
   - 知识点卡片展示
   - 错因标签展示

### 4.2.2 本地端运行逻辑

```text
用户拍题 / 输入
    │
    ├── 本地图片压缩、裁剪、去噪
    │
    ├── 生成 local_task_id
    │
    ├── 写入本地 pending_tasks
    │
    ├── 网络可用：上传云端
    │       └── 获取流式解题结果并缓存
    │
    └── 网络不可用：进入离线队列，待恢复后同步
```

### 4.2.3 本地缓存结构建议

移动端使用 SQLite，Web 端使用 IndexedDB。

```sql
local_questions
- local_id TEXT PRIMARY KEY
- server_id TEXT NULL
- user_id TEXT
- image_path TEXT NULL
- raw_text TEXT NULL
- ocr_text TEXT NULL
- answer_snapshot TEXT NULL
- status TEXT -- pending/synced/failed
- updated_at INTEGER

local_wrong_items
- local_id TEXT PRIMARY KEY
- server_id TEXT NULL
- question_id TEXT
- knowledge_points TEXT
- mistake_reason TEXT
- review_status TEXT
- version INTEGER
- updated_at INTEGER

local_sync_queue
- id TEXT PRIMARY KEY
- entity_type TEXT -- question/wrong_item/review
- entity_id TEXT
- action TEXT -- create/update/delete
- payload TEXT
- retry_count INTEGER
- status TEXT
- created_at INTEGER
```

---

## 4.3 大模型智能调用逻辑

### 4.3.1 调用链路

```text
用户题目输入
    │
    ▼
OCR / 文本清洗
    │
    ▼
题型识别与知识点初判
    │
    ▼
题库 / 知识点 RAG 检索
    │
    ▼
Prompt 编排
    │
    ▼
大模型生成分步解析
    │
    ▼
规则校验 + 数学一致性校验
    │
    ▼
必要时二次模型校验 / 降级处理
    │
    ▼
返回结构化结果
```

### 4.3.2 模型路由策略

| 任务 | 推荐模型策略 |
|---|---|
| OCR | 专用 OCR 模型，优先非 LLM |
| 题目清洗 | 小模型 / 规则模型 |
| 知识点分类 | 分类模型 + 知识点规则 |
| 分步解题 | 高准确率大模型 |
| 答案校验 | 独立模型或符号计算工具 |
| 变式题生成 | 中等成本模型 |
| 错因诊断 | 大模型 + 错误模式规则库 |
| 报告总结 | 中等成本模型 |

### 4.3.3 LLM Gateway 设计

LLM Gateway 统一封装不同模型供应商，避免业务服务直接依赖单一模型。

```text
LLM Gateway
├── Provider Adapter
│   ├── OpenAI-compatible Adapter
│   ├── Domestic Model Adapter
│   └── Private Model Adapter
├── Prompt Template Engine
├── Model Router
├── Token Budget Manager
├── Rate Limiter
├── Retry & Fallback
├── Response Validator
└── Audit Logger
```

### 4.3.4 Prompt 输入输出结构

请求统一封装为结构化对象：

```json
{
  "task_type": "solve_math_problem",
  "grade": "初二",
  "question_text": "已识别的题目文本",
  "image_refs": ["oss://xxx.jpg"],
  "known_context": {
    "chapter": "一次函数",
    "knowledge_candidates": ["函数图像", "待定系数法"]
  },
  "output_schema": "step_solution_v1"
}
```

模型输出要求：

```json
{
  "final_answer": "答案",
  "steps": [
    {
      "title": "步骤标题",
      "content": "推导过程",
      "formula": "LaTeX公式",
      "reason": "使用的数学依据"
    }
  ],
  "knowledge_points": [
    {
      "id": "kp_001",
      "name": "一元二次方程求根公式",
      "confidence": 0.92
    }
  ],
  "difficulty": "medium",
  "common_mistakes": ["符号变号错误", "公式套用错误"],
  "need_human_review": false
}
```

### 4.3.5 答案准确性校验策略

1. 结构校验
   - JSON Schema 校验
   - 必填字段校验
   - 步骤数量与最终答案存在性校验

2. 数学规则校验
   - 代数表达式化简校验
   - 方程代入校验
   - 单位 / 符号一致性校验

3. 多模型交叉校验
   - 高难题、低置信度题目触发第二模型复核
   - 两次答案不一致则进入保守返回模式

4. 工具增强
   - SymPy 用于代数计算
   - 自建规则库用于初中数学常见题型校验

---

## 4.4 用户学习数据存储架构

### 4.4.1 数据域划分

```text
用户域：账号、设备、年级、学习偏好
题目域：原题、OCR文本、标准化题干、图片
解题域：AI解析、步骤、模型版本、校验结果
错题域：错题记录、错因、复盘状态、掌握度
知识点域：知识点树、章节、教材版本、关联题型
行为域：点击、查看、收藏、复习、重做
报告域：日/周/月学习报告、考前复盘报告
```

### 4.4.2 核心数据表建议

#### users

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY,
  nickname VARCHAR(64),
  grade VARCHAR(16),
  role VARCHAR(16) DEFAULT 'student',
  created_at TIMESTAMP,
  updated_at TIMESTAMP
);
```

#### user_devices

```sql
CREATE TABLE user_devices (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  device_type VARCHAR(32),
  device_id VARCHAR(128),
  last_active_at TIMESTAMP,
  created_at TIMESTAMP
);
```

#### questions

```sql
CREATE TABLE questions (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  source_type VARCHAR(32), -- photo/text/import
  image_url TEXT,
  raw_text TEXT,
  ocr_text TEXT,
  normalized_text TEXT,
  subject VARCHAR(32) DEFAULT 'math',
  grade VARCHAR(16),
  difficulty VARCHAR(16),
  status VARCHAR(32),
  created_at TIMESTAMP,
  updated_at TIMESTAMP
);
```

#### solution_records

```sql
CREATE TABLE solution_records (
  id UUID PRIMARY KEY,
  question_id UUID REFERENCES questions(id),
  user_id UUID REFERENCES users(id),
  final_answer TEXT,
  solution_json JSONB,
  model_provider VARCHAR(64),
  model_name VARCHAR(64),
  prompt_version VARCHAR(64),
  validation_status VARCHAR(32),
  confidence NUMERIC(5,4),
  latency_ms INTEGER,
  created_at TIMESTAMP
);
```

#### knowledge_points

```sql
CREATE TABLE knowledge_points (
  id UUID PRIMARY KEY,
  name VARCHAR(128),
  parent_id UUID NULL,
  grade VARCHAR(16),
  chapter VARCHAR(128),
  textbook_version VARCHAR(64),
  path TEXT,
  created_at TIMESTAMP,
  updated_at TIMESTAMP
);
```

#### question_knowledge_points

```sql
CREATE TABLE question_knowledge_points (
  id UUID PRIMARY KEY,
  question_id UUID REFERENCES questions(id),
  knowledge_point_id UUID REFERENCES knowledge_points(id),
  confidence NUMERIC(5,4),
  source VARCHAR(32), -- model/rule/manual
  created_at TIMESTAMP
);
```

#### wrong_items

```sql
CREATE TABLE wrong_items (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  question_id UUID REFERENCES questions(id),
  solution_id UUID REFERENCES solution_records(id),
  mistake_reason VARCHAR(128),
  mistake_reason_detail TEXT,
  mastery_level INTEGER DEFAULT 0,
  review_status VARCHAR(32), -- new/reviewing/mastered
  next_review_at TIMESTAMP,
  version INTEGER DEFAULT 1,
  created_at TIMESTAMP,
  updated_at TIMESTAMP
);
```

#### review_records

```sql
CREATE TABLE review_records (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  wrong_item_id UUID REFERENCES wrong_items(id),
  action VARCHAR(32), -- redo/view/explain/mark_mastered
  result VARCHAR(32), -- correct/wrong/unknown
  duration_seconds INTEGER,
  created_at TIMESTAMP
);
```

#### variant_questions

```sql
CREATE TABLE variant_questions (
  id UUID PRIMARY KEY,
  source_question_id UUID REFERENCES questions(id),
  user_id UUID REFERENCES users(id),
  variant_text TEXT,
  answer TEXT,
  solution_json JSONB,
  difficulty VARCHAR(16),
  knowledge_points JSONB,
  model_name VARCHAR(64),
  created_at TIMESTAMP
);
```

#### sync_events

```sql
CREATE TABLE sync_events (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  device_id VARCHAR(128),
  entity_type VARCHAR(64),
  entity_id UUID,
  action VARCHAR(32),
  client_version INTEGER,
  server_version INTEGER,
  status VARCHAR(32),
  created_at TIMESTAMP
);
```

---

## 4.5 错题数据同步与缓存机制

### 4.5.1 同步目标

1. 支持学生在不同设备查看同一错题本。
2. 支持弱网环境下先本地保存，恢复网络后自动同步。
3. 支持错题状态、掌握度、复习记录的增量同步。
4. 避免重复题目、重复错题、版本覆盖问题。

### 4.5.2 同步策略

采用“本地优先 + 增量同步 + 服务端版本号”的方案。

```text
本地操作
  │
  ├── 写入本地数据库
  ├── 生成 sync_queue 记录
  ├── 如果在线则调用 Sync API
  └── 如果离线则等待网络恢复后重试
```

### 4.5.3 版本控制

每条错题记录包含：

```text
local_version：本地版本
server_version：服务端版本
updated_at：最后更新时间
last_modified_by：最后修改设备
```

冲突处理规则：

| 场景 | 处理方式 |
|---|---|
| 本地新增，服务端不存在 | 创建服务端记录 |
| 本地更新，服务端版本一致 | 正常更新 |
| 本地更新，服务端版本更高 | 合并非冲突字段，冲突字段采用服务端优先或提示刷新 |
| 重复错题 | 通过 question_hash + user_id 去重 |
| 删除冲突 | 采用软删除 deleted_at，避免误删 |

### 4.5.4 错题去重机制

生成题目指纹：

```text
question_hash = hash(normalized_text + main_knowledge_point + grade)
```

服务端创建错题前检查：

```sql
SELECT id FROM wrong_items
WHERE user_id = :user_id
AND question_id IN (
  SELECT id FROM questions WHERE question_hash = :question_hash
)
AND deleted_at IS NULL;
```

若存在，则更新原错题的复习状态和最近错误时间，而不是创建重复错题。

### 4.5.5 同步接口建议

#### 拉取增量

```http
GET /api/sync/pull?since=2025-01-01T00:00:00Z&device_id=xxx
```

返回：

```json
{
  "server_time": "2025-01-01T00:10:00Z",
  "items": [
    {
      "entity_type": "wrong_item",
      "entity_id": "uuid",
      "action": "upsert",
      "server_version": 3,
      "payload": {}
    }
  ]
}
```

#### 推送本地变更

```http
POST /api/sync/push
```

请求：

```json
{
  "device_id": "device_xxx",
  "changes": [
    {
      "client_change_id": "local_uuid",
      "entity_type": "wrong_item",
      "entity_id": "server_uuid_or_null",
      "action": "update",
      "client_version": 2,
      "base_server_version": 1,
      "payload": {}
    }
  ]
}
```

返回：

```json
{
  "results": [
    {
      "client_change_id": "local_uuid",
      "status": "success",
      "entity_id": "server_uuid",
      "server_version": 2
    }
  ]
}
```

---

## 5. 模块联动与数据流转路径

## 5.1 拍照解题主链路

```text
1. 学生端拍照
2. 本地端压缩图片并生成 local_task_id
3. 上传图片至对象存储，获得 image_url
4. 调用 OCR 服务识别题干
5. 题目标准化与去噪
6. 创建 questions 记录
7. 知识点初判与题库检索
8. LLM Gateway 编排 Prompt
9. 大模型生成分步解析
10. 数学规则和模型交叉校验
11. 写入 solution_records
12. 返回学生端流式展示
13. 若学生标记为错题，写入 wrong_items
14. 本地端缓存题目和解析快照
```

## 5.2 错题复盘链路

```text
1. 学生打开错题本
2. 学生端优先读取本地缓存
3. 后台拉取增量错题更新
4. 学生选择某道错题复盘
5. 调用 wrong_items + solution_records + knowledge_points
6. 根据错因和知识点生成复盘建议
7. 可调用 LLM 生成同类变式题
8. 学生完成重做
9. 写入 review_records
10. 更新 mastery_level 和 next_review_at
11. 同步至云端
```

## 5.3 学习报告生成链路

```text
1. 定时任务扫描用户学习数据
2. 聚合 questions、wrong_items、review_records
3. 统计薄弱知识点、错因分布、复习完成率
4. 必要时调用模型生成自然语言总结
5. 写入 report_snapshots
6. 学生端拉取报告
```

---

## 6. 移动端与网页端运行逻辑

### 6.1 移动端

特点：拍照高频、网络不稳定、需要本地缓存。

运行逻辑：

```text
App 启动
  ├── 校验登录态
  ├── 加载本地错题摘要
  ├── 后台拉取增量同步
  ├── 网络良好时上传 pending 队列
  └── 进入拍题 / 错题 / 复盘页面
```

关键策略：

1. 图片上传前本地压缩，控制在 500KB 至 1.5MB。
2. 解题结果采用 SSE 流式返回，减少等待感。
3. 错题本支持离线只读。
4. 未同步操作保存在本地 sync_queue。
5. 公式渲染组件按需加载。

### 6.2 Web 端

特点：适合长时间学习、报告查看、键盘输入题目。

运行逻辑：

```text
Web 访问
  ├── 加载用户云端数据
  ├── IndexedDB 缓存最近错题和报告
  ├── 支持图片拖拽上传 / 手动输入
  ├── 通过 API 获取解析结果
  └── 浏览器关闭前保存未提交状态
```

关键策略：

1. 使用 PWA 缓存静态资源。
2. IndexedDB 缓存最近 50 至 200 道错题摘要。
3. 大报告和历史解析分页加载。
4. 通过 Service Worker 提升弱网体验。

---

## 7. 关键业务接口建议

### 7.1 题目识别

```http
POST /api/questions/ocr
Content-Type: multipart/form-data
```

返回：

```json
{
  "question_id": "uuid",
  "ocr_text": "识别后的题目",
  "confidence": 0.91,
  "image_url": "https://..."
}
```

### 7.2 发起解题

```http
POST /api/solutions/solve
```

请求：

```json
{
  "question_id": "uuid",
  "grade": "初二",
  "mode": "step_by_step"
}
```

返回可采用 SSE：

```text
/event: step
/data: {"index":1,"content":"第一步..."}

/event: final
/data: {"final_answer":"...","solution_id":"uuid"}
```

### 7.3 添加错题

```http
POST /api/wrong-items
```

请求：

```json
{
  "question_id": "uuid",
  "solution_id": "uuid",
  "mistake_reason": "计算错误",
  "mistake_reason_detail": "移项时符号错误"
}
```

### 7.4 获取错题列表

```http
GET /api/wrong-items?status=reviewing&knowledge_point_id=xxx&page=1&page_size=20
```

### 7.5 生成变式题

```http
POST /api/variant-questions/generate
```

请求：

```json
{
  "wrong_item_id": "uuid",
  "difficulty": "same",
  "count": 3
}
```

### 7.6 提交复盘记录

```http
POST /api/review-records
```

请求：

```json
{
  "wrong_item_id": "uuid",
  "action": "redo",
  "result": "correct",
  "duration_seconds": 180
}
```

---

## 8. 性能策略

### 8.1 响应延迟目标

| 操作 | 目标耗时 |
|---|---|
| App 首页加载 | < 2s |
| 图片上传压缩 | < 1s 本地处理 |
| OCR 返回 | 1-3s |
| 首个解题步骤返回 | 3-6s |
| 完整解析返回 | 8-20s |
| 错题列表加载 | < 1s |
| 同步增量数据 | < 2s |

### 8.2 优化手段

1. 流式输出
   - 解题步骤边生成边返回。

2. 异步任务
   - 报告生成、变式题批量生成、质量审核入队处理。

3. 缓存
   - Redis 缓存知识点树、题库检索结果、热点 Prompt 配置。
   - 客户端缓存最近错题和解析快照。

4. 图片优化
   - 前端压缩。
   - 对象存储直传。
   - OCR 前裁剪和方向修正。

5. 模型成本与延迟控制
   - 简单任务使用小模型。
   - 高难解题才调用强模型。
   - 相似题结果可复用部分知识点识别结果。

---

## 9. 可靠性策略

### 9.1 服务可靠性

1. API Gateway 限流与熔断。
2. LLM Gateway 对不同模型供应商做自动降级。
3. OCR 服务失败后允许用户手动修正题干再解题。
4. 解题任务失败后保留 question_id，支持重新生成。
5. 异步任务使用消息队列，失败重试并进入死信队列。

### 9.2 数据可靠性

1. 核心业务表每日备份。
2. 对象存储开启版本管理或生命周期策略。
3. 错题删除采用软删除。
4. 同步数据使用幂等 client_change_id。
5. 重要更新记录 sync_events，便于追溯。

### 9.3 模型输出可靠性

1. 每次解题记录模型版本、Prompt 版本、校验状态。
2. 低置信度答案标记 need_human_review 或提示“建议核对”。
3. 高风险题目进入抽样审核池。
4. 用户反馈错误后可回流到质量审核系统。

---

## 10. 部署架构建议

### 10.1 MVP 阶段

```text
前端：Web/PWA + H5
后端：单体模块化服务
数据库：PostgreSQL
缓存：Redis
对象存储：云 OSS/S3
AI：外部大模型 API + OCR API
部署：云服务器 / 容器化部署
```

适合快速验证：拍题、解析、错题本、复盘报告。

### 10.2 成长期

```text
前端：Flutter App + Web
后端：微服务拆分
AI：独立 LLM Gateway + RAG 服务
数据：PostgreSQL + Redis + Vector DB + ClickHouse
消息队列：Kafka / RabbitMQ
部署：Kubernetes + CI/CD
监控：Prometheus + Grafana + ELK
```

适合高并发、模型多供应商、复杂数据分析。

---

## 11. 监控指标

### 11.1 技术指标

| 指标 | 说明 |
|---|---|
| API P95 延迟 | 核心接口性能 |
| OCR 成功率 | 图片识别质量 |
| 解题任务成功率 | AI链路稳定性 |
| 首 token 延迟 | 流式输出体验 |
| 模型调用失败率 | 供应商稳定性 |
| 同步失败率 | 多端数据可靠性 |
| 客户端崩溃率 | App稳定性 |

### 11.2 业务相关技术指标

| 指标 | 说明 |
|---|---|
| 错题创建成功率 | 错题链路可用性 |
| 复盘记录写入成功率 | 复盘链路可靠性 |
| 变式题生成成功率 | 模型生成能力 |
| 答案反馈错误率 | 解题质量监控 |
| 低置信度题目占比 | 模型策略优化依据 |

---

## 12. 推荐落地里程碑

### 阶段一：基础闭环

1. 学生登录。
2. 拍照 / 输入题目。
3. OCR 识别。
4. AI 分步解析。
5. 添加错题。
6. 错题列表。
7. 本地最近记录缓存。

### 阶段二：复盘增强

1. 错因诊断。
2. 知识点定位。
3. 变式题生成。
4. 复盘记录。
5. 掌握度更新。
6. 周度报告。

### 阶段三：稳定规模化

1. 多模型路由。
2. RAG 题库检索。
3. 后台质量审核。
4. 多端同步。
5. 数据看板。
6. 模型效果评估系统。

---

## 13. 架构结论

建议采用“轻量学生端 + 云端 AI 编排 + 本地优先缓存 + 增量同步”的整体架构。学生端只承担输入、展示、缓存和同步，不在本地执行复杂推理；云端通过 OCR、知识点检索、LLM Gateway、规则校验完成核心智能能力；学习数据以 PostgreSQL 为主存储，Redis 和本地 SQLite / IndexedDB 提升性能和弱网体验；错题数据通过版本号、增量同步、软删除和题目指纹去重保障多端一致性。该架构可从 MVP 平滑演进到高并发、多模型、可运营的正式产品形态。