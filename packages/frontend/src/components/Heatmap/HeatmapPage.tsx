import type { HeatmapTileState } from '@omnis/shared';
import { TreemapGrid } from './TreemapGrid';

/**
 * Mock data for all 11 super-topics with 4-8 sub-topics each (~50 total).
 * Ranges: activeUsers 0-80, openRooms 0-15, consensusLevel 0.1-0.95,
 * opinionChangeCount 0-20, dynamicSubtitle ~30% hot_update / ~20% new_consensus / ~50% null
 */
const MOCK_DATA: HeatmapTileState = {
  superTopics: [
    {
      id: 'st-1', name: 'מדעי הטבע והחיים',
      subTopics: [
        { id: 's1', name: 'אבולוציה ומוצא האדם', consensusLevel: 0.85, activeUsers: 12, openRooms: 3, isPulsing: false, opinionChangeCount: 1, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
        { id: 's2', name: 'שינויי אקלים', consensusLevel: 0.3, activeUsers: 55, openRooms: 12, isPulsing: true, opinionChangeCount: 8, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's3', name: 'פיזיקה קוונטית', consensusLevel: 0.6, activeUsers: 8, openRooms: 2, isPulsing: false, opinionChangeCount: 2, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
        { id: 's4', name: 'ביולוגיה סינתטית', consensusLevel: 0.45, activeUsers: 18, openRooms: 4, isPulsing: false, opinionChangeCount: 5, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's5', name: 'אסטרוביולוגיה', consensusLevel: 0.7, activeUsers: 6, openRooms: 1, isPulsing: false, opinionChangeCount: 0, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
      ]
    },
    {
      id: 'st-2', name: 'מתמטיקה ולוגיקה',
      subTopics: [
        { id: 's6', name: 'בינה מלאכותית ולמידת מכונה', consensusLevel: 0.45, activeUsers: 42, openRooms: 9, isPulsing: false, opinionChangeCount: 6, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's7', name: 'תורת המספרים', consensusLevel: 0.92, activeUsers: 3, openRooms: 1, isPulsing: false, opinionChangeCount: 0, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
        { id: 's8', name: 'לוגיקה פורמלית', consensusLevel: 0.88, activeUsers: 4, openRooms: 1, isPulsing: false, opinionChangeCount: 0, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
        { id: 's9', name: 'סטטיסטיקה בייסיאנית', consensusLevel: 0.55, activeUsers: 15, openRooms: 3, isPulsing: false, opinionChangeCount: 3, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
      ]
    },
    {
      id: 'st-3', name: 'הנדסה וטכנולוגיה',
      subTopics: [
        { id: 's10', name: 'אנרגיה מתחדשת', consensusLevel: 0.7, activeUsers: 30, openRooms: 7, isPulsing: false, opinionChangeCount: 3, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
        { id: 's11', name: 'רכב אוטונומי', consensusLevel: 0.35, activeUsers: 20, openRooms: 5, isPulsing: true, opinionChangeCount: 8, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's12', name: 'בלוקצ\'יין', consensusLevel: 0.2, activeUsers: 0, openRooms: 0, isPulsing: false, opinionChangeCount: 0, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
        { id: 's13', name: 'מחשוב קוונטי', consensusLevel: 0.5, activeUsers: 12, openRooms: 3, isPulsing: false, opinionChangeCount: 4, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's14', name: 'רובוטיקה', consensusLevel: 0.65, activeUsers: 9, openRooms: 2, isPulsing: false, opinionChangeCount: 1, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
        { id: 's15', name: '5G ותקשורת', consensusLevel: 0.4, activeUsers: 7, openRooms: 2, isPulsing: false, opinionChangeCount: 5, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
      ]
    },
    {
      id: 'st-4', name: 'מדעי הרפואה והבריאות',
      subTopics: [
        { id: 's16', name: 'חיסונים', consensusLevel: 0.35, activeUsers: 65, openRooms: 14, isPulsing: true, opinionChangeCount: 18, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's17', name: 'בריאות הנפש', consensusLevel: 0.75, activeUsers: 28, openRooms: 6, isPulsing: false, opinionChangeCount: 2, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
        { id: 's18', name: 'רפואה מותאמת אישית', consensusLevel: 0.6, activeUsers: 14, openRooms: 3, isPulsing: false, opinionChangeCount: 3, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
        { id: 's19', name: 'קנאביס רפואי', consensusLevel: 0.4, activeUsers: 22, openRooms: 5, isPulsing: false, opinionChangeCount: 7, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's20', name: 'הזדקנות וטיפול גריאטרי', consensusLevel: 0.8, activeUsers: 5, openRooms: 1, isPulsing: false, opinionChangeCount: 0, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
      ]
    },
    {
      id: 'st-5', name: 'פסיכולוגיה ומדעי הקוגניציה',
      subTopics: [
        { id: 's21', name: 'תודעה ורצון חופשי', consensusLevel: 0.2, activeUsers: 18, openRooms: 4, isPulsing: false, opinionChangeCount: 9, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's22', name: 'פסיכולוגיה חיובית', consensusLevel: 0.72, activeUsers: 10, openRooms: 2, isPulsing: false, opinionChangeCount: 1, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
        { id: 's23', name: 'הטיית אישור', consensusLevel: 0.85, activeUsers: 7, openRooms: 2, isPulsing: false, opinionChangeCount: 0, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
        { id: 's24', name: 'טיפול CBT vs פסיכודינמי', consensusLevel: 0.4, activeUsers: 13, openRooms: 3, isPulsing: false, opinionChangeCount: 5, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
      ]
    },
    {
      id: 'st-6', name: 'מדעי החברה',
      subTopics: [
        { id: 's25', name: 'אי-שוויון חברתי', consensusLevel: 0.5, activeUsers: 35, openRooms: 8, isPulsing: false, opinionChangeCount: 4, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
        { id: 's26', name: 'השפעת רשתות חברתיות', consensusLevel: 0.3, activeUsers: 28, openRooms: 6, isPulsing: true, opinionChangeCount: 10, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's27', name: 'הגירה גלובלית', consensusLevel: 0.25, activeUsers: 20, openRooms: 5, isPulsing: false, opinionChangeCount: 7, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's28', name: 'חינוך ציבורי', consensusLevel: 0.65, activeUsers: 11, openRooms: 3, isPulsing: false, opinionChangeCount: 2, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
      ]
    },
    {
      id: 'st-7', name: 'כלכלה וניהול',
      subTopics: [
        { id: 's29', name: 'הכנסה בסיסית אוניברסלית', consensusLevel: 0.25, activeUsers: 45, openRooms: 10, isPulsing: true, opinionChangeCount: 12, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's30', name: 'קריפטו כמטבע', consensusLevel: 0.15, activeUsers: 19, openRooms: 4, isPulsing: false, opinionChangeCount: 8, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's31', name: 'שוק הדיור', consensusLevel: 0.3, activeUsers: 38, openRooms: 8, isPulsing: true, opinionChangeCount: 9, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's32', name: 'אוטומציה ותעסוקה', consensusLevel: 0.5, activeUsers: 16, openRooms: 4, isPulsing: false, opinionChangeCount: 4, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
        { id: 's33', name: 'מיסוי עושר', consensusLevel: 0.2, activeUsers: 22, openRooms: 5, isPulsing: false, opinionChangeCount: 6, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
      ]
    },
    {
      id: 'st-8', name: 'מדעי המדינה וגיאופוליטיקה',
      subTopics: [
        { id: 's34', name: 'דמוקרטיה ישירה', consensusLevel: 0.45, activeUsers: 24, openRooms: 5, isPulsing: false, opinionChangeCount: 4, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
        { id: 's35', name: 'סכסוך ישראל-פלסטין', consensusLevel: 0.1, activeUsers: 80, openRooms: 15, isPulsing: true, opinionChangeCount: 20, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's36', name: 'עליית סין', consensusLevel: 0.4, activeUsers: 18, openRooms: 4, isPulsing: false, opinionChangeCount: 5, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's37', name: 'NATO והרחבתו', consensusLevel: 0.55, activeUsers: 10, openRooms: 2, isPulsing: false, opinionChangeCount: 2, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
        { id: 's38', name: 'משטרים אוטוריטריים', consensusLevel: 0.7, activeUsers: 8, openRooms: 2, isPulsing: false, opinionChangeCount: 1, dynamicSubtitle: null, lastUpdated: new Date().toISOString() },
      ]
    },
    {
      id: 'st-9', name: 'מדעי הרוח',
      subTopics: [
        { id: 's39', name: 'אתיקה של AI', consensusLevel: 0.35, activeUsers: 20, openRooms: 5, isPulsing: false, opinionChangeCount: 6, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's40', name: 'פילוסופיה של המדע', consensusLevel: 0.82, activeUsers: 5, openRooms: 1, isPulsing: false, opinionChangeCount: 0, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
        { id: 's41', name: 'גבולות חופש הביטוי', consensusLevel: 0.3, activeUsers: 25, openRooms: 6, isPulsing: false, opinionChangeCount: 8, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's42', name: 'דת ומדע', consensusLevel: 0.2, activeUsers: 15, openRooms: 3, isPulsing: false, opinionChangeCount: 7, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
      ]
    },
    {
      id: 'st-10', name: 'מדעי הסביבה והקיימות',
      subTopics: [
        { id: 's43', name: 'אנרגיה גרעינית', consensusLevel: 0.45, activeUsers: 22, openRooms: 5, isPulsing: false, opinionChangeCount: 5, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's44', name: 'טבעונות כפתרון אקלימי', consensusLevel: 0.3, activeUsers: 18, openRooms: 4, isPulsing: false, opinionChangeCount: 6, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's45', name: 'ניהול מים', consensusLevel: 0.75, activeUsers: 8, openRooms: 2, isPulsing: false, opinionChangeCount: 1, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
        { id: 's46', name: 'זיהום פלסטיק', consensusLevel: 0.9, activeUsers: 6, openRooms: 1, isPulsing: false, opinionChangeCount: 0, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
      ]
    },
    {
      id: 'st-11', name: 'אומנויות יישומיות ועיצוב',
      subTopics: [
        { id: 's47', name: 'AI בעיצוב גרפי', consensusLevel: 0.3, activeUsers: 15, openRooms: 3, isPulsing: false, opinionChangeCount: 6, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's48', name: 'אדריכלות ירוקה', consensusLevel: 0.75, activeUsers: 9, openRooms: 2, isPulsing: false, opinionChangeCount: 1, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
        { id: 's49', name: 'אמנות דיגיטלית ו-NFT', consensusLevel: 0.15, activeUsers: 11, openRooms: 3, isPulsing: false, opinionChangeCount: 9, dynamicSubtitle: 'hot_update', lastUpdated: new Date().toISOString() },
        { id: 's50', name: 'עיצוב UX ונגישות', consensusLevel: 0.8, activeUsers: 7, openRooms: 2, isPulsing: false, opinionChangeCount: 0, dynamicSubtitle: 'new_consensus', lastUpdated: new Date().toISOString() },
      ]
    },
  ],
};

/**
 * HeatmapPage — main page for the tile-based heatmap view.
 * Uses mock data for visual development.
 * Renders a D3-based hierarchical treemap layout.
 */
export function HeatmapPage() {
  return (
    <div className="space-y-6 w-full">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-white mb-1">מפת חום</h1>
        <p className="text-sm text-slate-400">סקירת נושאים לפי קונצנזוס, פעילות ושינויים</p>
      </div>

      {/* Filters placeholder */}
      <div>{/* FilterPanel will go here */}</div>

      {/* Timeline placeholder */}
      <div>{/* TimelineSlider will go here */}</div>

      {/* Treemap visualization */}
      <div className="w-full">
        <TreemapGrid data={MOCK_DATA} />
      </div>
    </div>
  );
}
