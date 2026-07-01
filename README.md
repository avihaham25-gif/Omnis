# שיח בין רעיונות — Discourse Platform

פלטפורמת דיון אנונימית בזמן אמת למיפוי תובנות קולקטיביות ועדכון קונצנזוס אנושי. המערכת מבוססת על תיווך AI המבצע סינתזה רעיונית במקום דיאלוג ישיר.

## Prerequisites

- **Node.js** >= 18.0.0
- **PostgreSQL** >= 14
- **Redis** >= 7
- **npm** >= 9 (workspaces support)
- **OpenAI API Key** (GPT-4 access)

## Quick Start (Docker)

```bash
# Clone and start all services
docker-compose up -d

# Run database migrations
npm run migrate -w packages/backend

# Access the app
# Frontend: http://localhost:5173
# Backend API: http://localhost:3000
# Health check: http://localhost:3000/health
```

## Manual Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

```bash
cp packages/backend/.env.example packages/backend/.env
```

Edit `packages/backend/.env`:
```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/omnis_dev
REDIS_URL=redis://localhost:6379
OPENAI_API_KEY=sk-your-key-here
PORT=3000
CORS_ORIGIN=http://localhost:5173
```

### 3. Setup Database

```bash
# Create the database
createdb omnis_dev

# Run migrations (creates tables + seed data)
npm run migrate -w packages/backend
```

### 4. Run Development Servers

```bash
# Backend (port 3000)
npm run dev -w packages/backend

# Frontend (port 5173) — in a separate terminal
npm run dev -w packages/frontend
```

## Project Structure

```
omnis/
├── packages/
│   ├── backend/          # Node.js + Express + Socket.IO
│   │   ├── src/
│   │   │   ├── server.ts           # HTTP + WebSocket server
│   │   │   ├── services/           # Business logic (8 services)
│   │   │   ├── routes/             # REST API endpoints
│   │   │   ├── events/             # Socket.IO event handlers
│   │   │   ├── middleware/         # Auth middleware
│   │   │   ├── redis/              # Redis client + keys + utils
│   │   │   └── db/                 # PostgreSQL connection + migrations
│   │   └── __tests__/              # 359 unit tests
│   │
│   ├── frontend/         # React + TypeScript + Vite + Tailwind
│   │   ├── src/
│   │   │   ├── App.tsx             # Root with routing
│   │   │   ├── components/         # UI components (ChatRoom, Heatmap, etc.)
│   │   │   ├── stores/             # Zustand state (4 stores)
│   │   │   ├── hooks/              # Integration hooks (useSession, useRoom, etc.)
│   │   │   ├── services/           # API client + Socket manager
│   │   │   ├── layouts/            # AppLayout
│   │   │   └── pages/              # KnowledgePage
│   │   └── __tests__/              # 136 component tests
│   │
│   └── shared/           # TypeScript types shared between packages
│       └── src/types.ts            # All interfaces + type definitions
│
├── docker-compose.yml
├── tsconfig.base.json
└── package.json          # Workspace root
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm test` | Run all tests (backend + frontend) |
| `npm run dev -w packages/backend` | Start backend dev server |
| `npm run dev -w packages/frontend` | Start frontend dev server |
| `npm run build -w packages/backend` | Build backend |
| `npm run build -w packages/frontend` | Build frontend |
| `npm run typecheck:backend` | TypeScript check (backend) |
| `npm run migrate -w packages/backend` | Run DB migrations |

## Testing

```bash
# All tests
npm test

# Backend only (359 tests)
npm run test -w packages/backend

# Frontend only (136 tests)
npm run test -w packages/frontend

# With coverage
npm run test:coverage -w packages/backend
npm run test:coverage -w packages/frontend
```

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for full system design.

## API Endpoints

### Public (no auth)
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/session` | Create anonymous session |
| GET | `/api/heatmap` | Full heatmap state |
| GET | `/api/heatmap/:subTopicId` | Sub-topic details |
| GET | `/api/reports` | Paginated reports |
| GET | `/api/reports/:id` | Specific report |
| GET | `/api/consensus/:subTopicId` | Consensus stats |

### Protected (requires X-Session-Token)
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/rooms` | Create chat room |
| GET | `/api/rooms/active` | User's active rooms |
| GET | `/api/rooms/:id` | Room state |
| GET | `/api/reputation` | User's reputation breakdown |
| GET | `/api/reputation/profile` | 5-star profile |
| GET | `/api/reputation/:subTopicId` | Topic reputation |
| GET | `/api/suggest/:subTopicId` | AI prompt suggestion |

### WebSocket Events
| Event | Direction | Description |
|-------|-----------|-------------|
| `join-room` | Client→Server | Join a chat room |
| `leave-room` | Client→Server | Leave a chat room |
| `send-message` | Client→Server | Send message (AI-processed) |
| `propose-change` | Client→Server | Propose prompt change |
| `cast-vote` | Client→Server | Vote on proposal |
| `like-message` | Client→Server | Like a message |
| `subscribe-heatmap` | Client→Server | Start receiving heatmap updates |
| `new-message` | Server→Client | Processed message broadcast |
| `heatmap-update` | Server→Client | Bubble state change |
| `heatmap-pulse` | Server→Client | Consensus break animation |

## Privacy & Anonymity

- **Zero IP storage** — never logged, never stored
- **Randomized aliases** — different number per room, non-sequential
- **Message PII scrubbing** — AI removes identifying info before broadcast
- **Ephemeral data** — all room data destroyed on close via `cleanupRoomData()`
- **SHA-256 hashing** — session tokens hashed for reputation, never stored raw
- **sessionStorage** — token auto-clears when browser tab closes
- **No cookies** — authentication via header only

## License

Private — All rights reserved.
