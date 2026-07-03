# Changelog

## [1.1.0] - 2025-07-15

### Added
- **Homepage Redesign**: New 3-zone layout (Header + Chat Sidebar + Dashboard)
- **Trends Feed**: Live trending content from Twitter/X via Apify API proxy
  - Topic filtering (11 academic categories with keyword matching)
  - Time filtering (hour/day/week/month/all)
  - Popularity sorting (score = likes + retweets×2 + replies×1.5)
  - Focus modal for expanded tweet view
- **Chat Sidebar**: Up to 5 concurrent chat tabs with per-room message isolation
- **Deep Navy Theme**: Extended Tailwind config with navy color palette
- **Backend Trends Proxy**: `/api/trends` endpoint with 2-min cache
- **Ollama Integration**: Local AI model (llama3) replaces OpenAI
- **AI Filter System**: Surgical text filtering with hardcoded regex layer + AI layer
  - Regex catches: insults, threats, cities, ages, professions, addresses
  - AI catches: contextual/novel issues
  - Non-blocking: messages always delivered, never fully dropped

### Changed
- `AppLayout.tsx`: Rewritten with fixed header (nav center), chat-only sidebar, wide main area
- `App.tsx`: Dashboard as home (`/`), heatmap moved to `/heatmap`
- Navigation moved from sidebar to header (horizontal)
- `MessageInput.tsx`: Focus management via setTimeout (non-blocking)
- `ai-mediator.ts`: Filter-only mode (no message transformation), fail-open on errors
- `socket-manager.ts`: Per-room message routing (sidebar vs global store)
- `chat-events.ts`: `new-message` event includes `roomId` for client-side routing

### Fixed
- Message isolation between sidebar chat tabs (per-room state in Zustand)
- Hebrew RTL display in message bubbles
- Session token retry on 401
- Redis "Security ATTACK" errors (removed volume persistence)
- Frontend focus loss after sending messages

### Data Mapping (Apify API)
- `tweet.author.fullname` → user display name
- `tweet.author.avatar` → profile image (with "default" URL detection)
- `tweet.stats.likes` → like count
- `tweet.stats.retweets` → retweet count
- `tweet.stats.replies` → reply count
- `tweet.createdAt` → publication timestamp

## [1.0.0] - 2025-07-01

### Initial Release
- Anonymous discourse platform with AI mediation
- PostgreSQL + Redis + Socket.IO backend
- React + Tailwind + Zustand + D3.js frontend
- Session management (SHA-256 hashed tokens)
- Chat rooms with real-time messaging
- Reputation system with domain-based stars
- Heatmap visualization of discussion topics
- Knowledge base (summary reports)
- Docker Compose deployment
