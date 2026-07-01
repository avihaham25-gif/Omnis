# Architecture — שיח בין רעיונות

## System Overview

```
┌──────────────────────────────────────────────────────────────────────┐
│                          CLIENTS (Browser)                           │
│  React + TypeScript + Tailwind + D3.js + Zustand + Socket.IO Client │
└────────────────────────┬────────────────┬────────────────────────────┘
                         │ REST API       │ WebSocket
                         │ (HTTP)         │ (Socket.IO)
┌────────────────────────┴────────────────┴────────────────────────────┐
│                         API GATEWAY                                    │
│              Express + Socket.IO Server (Node.js)                      │
│  ┌──────────────┐  ┌───────────────┐  ┌────────────────────────┐    │
│  │ REST Routes  │  │ WS Events     │  │ Auth Middleware         │    │
│  │ /api/*       │  │ chat/vote/map │  │ X-Session-Token        │    │
│  └──────────────┘  └───────────────┘  └────────────────────────┘    │
├──────────────────────────────────────────────────────────────────────┤
│                        SERVICE LAYER                                   │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌────────────┐ │
│  │   Session    │ │  Chat Room   │ │   Voting     │ │ AI Mediator│ │
│  │   Manager    │ │   Manager    │ │   Service    │ │  (GPT-4)   │ │
│  └──────────────┘ └──────────────┘ └──────────────┘ └────────────┘ │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌────────────┐ │
│  │  Reputation  │ │   Summary    │ │   Heatmap    │ │    AI      │ │
│  │   Engine     │ │  Generator   │ │  Aggregator  │ │ Suggestion │ │
│  └──────────────┘ └──────────────┘ └──────────────┘ └────────────┘ │
├──────────────────────────────────────────────────────────────────────┤
│                         DATA LAYER                                     │
│  ┌─────────────────────────┐  ┌──────────────────────────────────┐  │
│  │   PostgreSQL             │  │   Redis                          │  │
│  │   (Persistent)           │  │   (Ephemeral + Real-time)        │  │
│  │                          │  │                                  │  │
│  │   • super_topics         │  │   • session:{token} (24h TTL)    │  │
│  │   • sub_topics           │  │   • room:{roomId} (state)        │  │
│  │   • chat_rooms (meta)    │  │   • messages:{roomId} (list)     │  │
│  │   • summary_reports      │  │   • aliases:{roomId} (mapping)   │  │
│  │   • reputation           │  │   • tabs:{token} (active rooms)  │  │
│  │   • consensus_stats      │  │   • vote:{voteId} (5min TTL)     │  │
│  │                          │  │   • heatmap:{subTopicId} (live)   │  │
│  │   NO session tokens!     │  │   • Pub/Sub: heatmap-update/pulse│  │
│  └─────────────────────────┘  └──────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
                         │
                         ▼
              ┌─────────────────────┐
              │   OpenAI GPT-4 API  │
              │   (External)        │
              │   • PII Detection   │
              │   • Message Rewrite │
              │   • Transform       │
              │   • Summarize       │
              │   • Suggest Prompts │
              └─────────────────────┘
```

## Data Flow — Message Lifecycle

```
User types message
       │
       ▼
[WebSocket: send-message] → emit 'message-processing' to sender
       │
       ▼
┌──────────────────────────────────────┐
│         AI MEDIATOR PIPELINE         │
│                                      │
│  ┌─────────┐ ┌─────────┐ ┌────────┐ │
│  │detectPII│ │detectProf│ │detectOff│ │  ← Promise.all (parallel)
│  └────┬────┘ └────┬────┘ └───┬────┘ │
│       └───────────┼──────────┘      │
│                   ▼                  │
│   offensive (med/high)? → FILTER    │
│   PII or professional?  → REWRITE   │
│   clean?                → TRANSFORM │
└──────────────────┬───────────────────┘
                   │
                   ▼
[Redis: rpush messages:{roomId}] — ephemeral storage
                   │
                   ▼
[Socket.IO: broadcast 'new-message' to room]
                   │
                   ▼
[Client: Zustand addMessage → React re-render]
```

## Data Flow — Room Closure

```
Last user leaves room
       │
       ▼
leaveRoom() → cleanupRoomData()
       │              │
       │              ├── DELETE room:{roomId}
       │              ├── DELETE messages:{roomId}  ← ALL traces destroyed
       │              ├── DELETE aliases:{roomId}
       │              └── SREM from all tabs:*
       │
       ▼
generateReport() → AI summarizes → 5-10 conclusions
       │
       ▼
PostgreSQL: INSERT summary_reports
       │
       ▼
triggerHeatmapUpdate() (fire-and-forget)
       │
       ├── UPSERT consensus_stats (running average)
       ├── UPDATE sub_topics consensus_level
       ├── HSET Redis heatmap:{subTopicId}
       ├── PUBLISH 'heatmap-update'
       └── detectConsensusBreach() → isPulsing? → PUBLISH 'heatmap-pulse'
```

## Privacy Architecture

```
┌─────────────────────────────────────────────────┐
│              PRIVACY GUARANTEES                   │
├─────────────────────────────────────────────────┤
│                                                  │
│  Session Token (UUID v4)                         │
│  ├── Created: random, no IP/user-agent stored    │
│  ├── Redis: only createdAt + lastActivity        │
│  ├── PostgreSQL: NEVER stored (only SHA-256 hash)│
│  └── Client: sessionStorage (auto-clears)        │
│                                                  │
│  Room Participation                              │
│  ├── Aliases: randomized per room (1-5)          │
│  ├── Same user → different alias per room        │
│  ├── Alias mapping: Redis only (ephemeral)       │
│  └── On room close: ALL data destroyed           │
│                                                  │
│  Messages                                        │
│  ├── Raw message: NEVER broadcast or stored      │
│  ├── PII detected → complete rewrite             │
│  ├── Professional info → complete rewrite        │
│  ├── Offensive → filtered (never sent)           │
│  └── Clean → constructive transform only         │
│                                                  │
│  Reputation                                      │
│  ├── Stored by SHA-256(token), not token itself  │
│  ├── Only aggregated counters (no event history) │
│  ├── Cannot reconstruct "who liked whom"         │
│  └── Visible only to the user themselves         │
│                                                  │
│  Public Data (Knowledge Base)                    │
│  ├── Reports: thematic conclusions only          │
│  ├── Star distribution: count per level only     │
│  ├── No room IDs, no participant identities      │
│  └── Pagination capped at 20 (anti-scraping)     │
│                                                  │
└─────────────────────────────────────────────────┘
```

## Technology Stack

| Layer | Technology | Reasoning |
|-------|-----------|-----------|
| Frontend | React 18 + TypeScript | Component modularity, strong typing |
| State | Zustand | Lightweight, separate stores for surgical re-renders |
| Styling | Tailwind CSS (dark mode) | Utility-first, Polymarket aesthetic |
| Visualization | D3.js | Custom force-directed heatmap |
| Real-time (client) | Socket.IO Client | Reconnection, event-driven |
| Backend | Node.js + Express | Async I/O, ecosystem |
| Real-time (server) | Socket.IO Server | Rooms, namespaces, Pub/Sub bridge |
| AI | OpenAI GPT-4 | NLU, message transformation |
| Database | PostgreSQL 16 | Relational, JSONB, full-text |
| Cache/Real-time | Redis 7 | Pub/Sub, TTL, atomic operations |
| Testing | Vitest + fast-check | Fast, PBT support, TypeScript native |
| Build | Vite | Fast HMR, ESM-native |

## Concurrency & Atomicity

| Operation | Mechanism |
|-----------|-----------|
| Room join (max 5) | Redis Lua script — atomic check + reserve |
| Vote casting | Redis Lua script — duplicate prevention + threshold |
| Heatmap update | Redis pipeline — multi-field atomic write |
| Consensus breach | Threshold check + auto-expire timer |
| Reputation update | Redis HINCRBY (atomic) + async PG persist |

## Test Coverage

| Package | Files | Tests | Coverage Focus |
|---------|-------|-------|----------------|
| Backend | 16 | 359 | Services, routes, WebSocket events |
| Frontend | 10 | 136 | Components, stores, hooks, integration |
| **Total** | **26** | **495** | Full stack |
