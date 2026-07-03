# Tasks

## Task 1: Build the Layout Skeleton

- [x] 1.1 Modify AppLayout.tsx to implement 3-zone layout (Header, Sidebar, Main)
- [x] 1.2 Add navy color palette to Tailwind config
- [x] 1.3 Implement fixed Header with brand, category banners, and new-chat button
- [x] 1.4 Implement fixed Chat Sidebar with placeholder content
- [x] 1.5 Implement scrollable Main area with Outlet
- [x] 1.6 Verify existing routes and CreateRoom modal still work

## Task 2: Extract Layout Components

- [ ] 2.1 Extract Header into components/Layout/Header.tsx
- [ ] 2.2 Extract ChatSidebar into components/Layout/ChatSidebar.tsx
- [ ] 2.3 Connect ChatSidebar to Zustand room-store

## Task 3: Build Topic Dashboard

- [ ] 3.1 Create TopicCard component
- [ ] 3.2 Create TopicDashboard grid component
- [ ] 3.3 Connect to heatmap-store for live data
- [ ] 3.4 Implement category filtering from Header banners

## Task 4: Category Drilldown Page

- [ ] 4.1 Create DrilldownPage with filtered HeatmapCanvas
- [ ] 4.2 Add route and navigation from TopicCard clicks
- [ ] 4.3 Display API-enriched content panel

## Task 5: News API Integration

- [ ] 5.1 Create backend proxy route for news
- [ ] 5.2 Create frontend news-api service with caching
- [ ] 5.3 Integrate headlines into TopicCards

## Task 6: Finance API Integration

- [ ] 6.1 Create backend proxy route for financial data
- [ ] 6.2 Create frontend finance-api service with caching
- [ ] 6.3 Integrate mini D3 charts into economy TopicCards
