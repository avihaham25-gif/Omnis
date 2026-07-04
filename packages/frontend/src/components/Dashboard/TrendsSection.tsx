import { useState, useEffect, useCallback, useMemo } from 'react';

// ─── Types ───

interface TweetItem {
  [key: string]: unknown;
}

// ─── Constants ───

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const REFRESH_MS = 3 * 60 * 1000;
const CARD_HEIGHT = '300px';

const GENERAL_TOPICS = [
  'מדעי הטבע והחיים', 'מתמטיקה ולוגיקה', 'הנדסה וטכנולוגיה',
  'מדעי הרפואה והבריאות', 'פסיכולוגיה ומדעי הקוגניציה', 'מדעי החברה',
  'כלכלה וניהול', 'מדעי המדינה וגיאופוליטיקה', 'מדעי הרוח',
  'מדעי הסביבה והקיימות', 'אומנויות יישומיות',
];

const TOPIC_KEYWORDS: Record<string, string[]> = {
  'מדעי הטבע והחיים': ['science', 'מדע', 'biology', 'ביולוגיה', 'physics', 'פיזיקה', 'chemistry', 'כימיה', 'nature', 'טבע', 'space', 'חלל', 'DNA', 'evolution'],
  'מתמטיקה ולוגיקה': ['math', 'מתמטיקה', 'לוגיקה', 'algorithm', 'אלגוריתם', 'statistics', 'סטטיסטיקה', 'data', 'proof'],
  'הנדסה וטכנולוגיה': ['tech', 'technology', 'טכנולוגיה', 'engineering', 'הנדסה', 'AI', 'software', 'תוכנה', 'startup', 'סטארטאפ', 'code', 'cyber', 'סייבר'],
  'מדעי הרפואה והבריאות': ['health', 'בריאות', 'רפואה', 'medical', 'תרופה', 'vaccine', 'חיסון', 'hospital', 'doctor', 'disease', 'מחלה'],
  'פסיכולוגיה ומדעי הקוגניציה': ['psychology', 'פסיכולוגיה', 'cognitive', 'קוגניטיבי', 'brain', 'מוח', 'mental', 'נפשי', 'therapy', 'consciousness'],
  'מדעי החברה': ['society', 'חברה', 'sociology', 'סוציולוגיה', 'culture', 'תרבות', 'community', 'social', 'demographic'],
  'כלכלה וניהול': ['economy', 'כלכלה', 'finance', 'פיננסים', 'market', 'שוק', 'stock', 'מניות', 'inflation', 'אינפלציה', 'business', 'management', 'ניהול', 'bank'],
  'מדעי המדינה וגיאופוליטיקה': ['politics', 'פוליטיקה', 'government', 'ממשלה', 'election', 'בחירות', 'democracy', 'war', 'מלחמה', 'diplomacy', 'security', 'ביטחון', 'geopolitics'],
  'מדעי הרוח': ['philosophy', 'פילוסופיה', 'history', 'היסטוריה', 'ethics', 'אתיקה', 'religion', 'דת', 'literature', 'ספרות'],
  'מדעי הסביבה והקיימות': ['climate', 'אקלים', 'environment', 'סביבה', 'sustainability', 'קיימות', 'energy', 'אנרגיה', 'pollution', 'green', 'ירוק'],
  'אומנויות יישומיות': ['design', 'עיצוב', 'art', 'אמנות', 'architecture', 'אדריכלות', 'creative', 'fashion', 'אופנה', 'visual', 'film', 'music'],
};

const TIME_FILTERS = [
  { label: 'שעה אחרונה', ms: 60 * 60 * 1000 },
  { label: 'יום אחרון', ms: 24 * 60 * 60 * 1000 },
  { label: 'שבוע אחרון', ms: 7 * 24 * 60 * 60 * 1000 },
  { label: 'חודש אחרון', ms: 30 * 24 * 60 * 60 * 1000 },
];

// ─── Helpers (module-level) ───

function dig(obj: unknown, ...paths: string[]): unknown {
  for (const path of paths) {
    const keys = path.split('.');
    let val: unknown = obj;
    for (const k of keys) {
      if (val && typeof val === 'object' && k in (val as Record<string, unknown>)) {
        val = (val as Record<string, unknown>)[k];
      } else { val = undefined; break; }
    }
    if (val !== undefined && val !== null && val !== '') return val;
  }
  return undefined;
}

function str(obj: unknown, ...paths: string[]): string {
  const v = dig(obj, ...paths);
  return typeof v === 'string' ? v : '';
}

function num(obj: unknown, ...paths: string[]): number {
  const v = dig(obj, ...paths);
  if (typeof v === 'number') return v;
  if (typeof v === 'string') { const n = parseInt(v, 10); return isNaN(n) ? 0 : n; }
  return 0;
}

function extractText(item: TweetItem): string {
  return str(item, 'tweet.full_text', 'tweet.text', 'tweet.content', 'full_text', 'text', 'content', 'tweetText', 'body');
}

function extractUserName(item: TweetItem): string {
  return str(item, 'tweet.author.fullname', 'tweet.author.name', 'author.fullname', 'author.name', 'user.name', 'author.userName', 'user.screen_name', 'userName', 'name') || '';
}

function extractUserHandle(item: TweetItem): string {
  return str(item, 'tweet.author.username', 'tweet.author.userName', 'author.username', 'author.userName', 'user.screen_name', 'screenName') || '';
}

function extractProfileImage(item: TweetItem): string {
  const url = str(item, 'tweet.author.avatar', 'tweet.author.profilePicture', 'author.avatar', 'author.profilePicture', 'author.profileImageUrl',
    'user.profile_image_url_https', 'user.profile_image_url', 'profileImageUrl', 'avatar');
  if (url && url.toLowerCase().includes('default')) return '';
  return url;
}

/**
 * Cleans date strings that contain middle-dot separators (·, •, ∙, ‧)
 * which prevent Date parsing. Example: "Jul 3, 2026 · 10:34 PM UTC" → "Jul 3, 2026 10:34 PM UTC"
 */
function cleanDateString(raw: string): string {
  return raw.replace(/[·•∙‧]/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractDateMs(item: TweetItem): number {
  const raw = str(item, 'tweet.createdAt', 'tweet.created_at', 'tweet.date', 'tweet.timestamp',
    'createdAt', 'created_at', 'date', 'timestamp', 'publishedAt');
  if (!raw) {
    // Try numeric field directly
    const numTs = num(item, 'tweet.timestamp', 'tweet.date', 'timestamp', 'date', 'tweet.timestamp_ms');
    if (numTs > 0) return numTs > 1e12 ? numTs : numTs * 1000;
    return 0;
  }
  // Numeric string (Unix epoch)
  if (/^\d+$/.test(raw)) {
    const n = parseInt(raw, 10);
    const ms = raw.length >= 13 ? n : n * 1000;
    const d = new Date(ms);
    if (!isNaN(d.getTime())) return d.getTime();
    return 0;
  }
  // String date — clean middle-dot before parsing
  const cleaned = cleanDateString(raw);
  const d = new Date(cleaned);
  return isNaN(d.getTime()) ? 0 : d.getTime();
}

function extractDateFormatted(item: TweetItem): string {
  const ms = extractDateMs(item);
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleString('he-IL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
}

function extractLikes(item: TweetItem): number {
  return num(item, 'tweet.stats.likes', 'tweet.likeCount', 'tweet.favorite_count',
    'stats.likes', 'public_metrics.like_count', 'likeCount', 'favorite_count', 'likes', 'favouriteCount',
    'tweet.public_metrics.like_count');
}

function extractRetweets(item: TweetItem): number {
  return num(item, 'tweet.stats.retweets', 'tweet.retweetCount', 'tweet.retweet_count',
    'stats.retweets', 'public_metrics.retweet_count', 'retweetCount', 'retweet_count', 'retweets',
    'tweet.public_metrics.retweet_count');
}

function extractReplies(item: TweetItem): number {
  return num(item, 'tweet.stats.replies', 'tweet.replyCount', 'tweet.reply_count',
    'stats.replies', 'public_metrics.reply_count', 'replyCount', 'reply_count', 'replies',
    'tweet.public_metrics.reply_count');
}

function popularityScore(item: TweetItem): number {
  return extractLikes(item) + (extractRetweets(item) * 2) + (extractReplies(item) * 1.5);
}

function matchesTopic(item: TweetItem, topic: string): boolean {
  const keywords = TOPIC_KEYWORDS[topic];
  if (!keywords) return true;
  const text = extractText(item).toLowerCase();
  return keywords.some(kw => text.includes(kw.toLowerCase()));
}

function fmtCount(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

const DEFAULT_AVATAR = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect fill="%23334155" width="40" height="40" rx="20"/><text x="20" y="26" text-anchor="middle" fill="%2394a3b8" font-size="16">?</text></svg>';

// ─── Component ───

export function TrendsSection() {
  const [tweets, setTweets] = useState<TweetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [topicFilter, setTopicFilter] = useState<string | null>(null);
  const [timeFilter, setTimeFilter] = useState<typeof TIME_FILTERS[number] | null>(null); // null = all time
  const [sortBy, setSortBy] = useState<'recent' | 'popular'>('recent');
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);

  const fetchTrends = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/trends`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as TweetItem[];
      // TEMP DEBUG — JSON.stringify for full readable output. Remove after investigation.
      console.log('[Trends DEBUG] All items stats/dates:', JSON.stringify(data.slice(0, 10).map(item => ({
        author: (item as Record<string, unknown>)?.author && ((item as Record<string, unknown>).author as Record<string, unknown>)?.fullname,
        date: (item as Record<string, unknown>)?.date,
        date_short: (item as Record<string, unknown>)?.date_short,
        stats: (item as Record<string, unknown>)?.stats,
        type: (item as Record<string, unknown>)?.type,
      })), null, 2));
      setTweets(data.slice(0, 30));
      setError(null);
    } catch (err) {
      setError('לא ניתן לטעון טרנדים');
      console.warn('[Trends]', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTrends();
    const interval = setInterval(fetchTrends, REFRESH_MS);
    return () => clearInterval(interval);
  }, [fetchTrends]);

  const filteredTweets = useMemo(() => {
    let result = [...tweets];
    if (topicFilter) result = result.filter(t => matchesTopic(t, topicFilter));
    if (timeFilter) {
      const cutoff = Date.now() - timeFilter.ms;
      result = result.filter(t => { const d = extractDateMs(t); return d === 0 || d >= cutoff; });
    }
    if (sortBy === 'popular') result.sort((a, b) => popularityScore(b) - popularityScore(a));
    else result.sort((a, b) => extractDateMs(b) - extractDateMs(a));
    return result;
  }, [tweets, topicFilter, timeFilter, sortBy]);

  if (loading) {
    return (
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-white">טרנדים ונושאים חמים</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="rounded-xl animate-pulse" style={{ backgroundColor: 'rgba(26, 39, 68, 0.4)', height: CARD_HEIGHT }} />
          ))}
        </div>
      </div>
    );
  }

  if (error && tweets.length === 0) {
    return (
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-white">טרנדים ונושאים חמים</h2>
        <p className="text-sm text-slate-500">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-white">טרנדים ונושאים חמים</h2>
        <span className="text-[10px] text-slate-500">{filteredTweets.length} תוצאות</span>
      </div>

      {/* ─── Topics — single line, small text ─── */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          onClick={() => setTopicFilter(null)}
          className={`px-2 py-1 text-[10px] rounded-md transition-colors ${!topicFilter ? 'bg-blue-500/20 text-blue-300' : 'text-slate-400 hover:text-white hover:bg-[#1a2744]/50'}`}
        >הכל</button>
        {GENERAL_TOPICS.map(t => (
          <button
            key={t}
            onClick={() => setTopicFilter(t)}
            className={`px-2 py-1 text-[10px] rounded-md whitespace-nowrap transition-colors ${topicFilter === t ? 'bg-blue-500/20 text-blue-300' : 'text-slate-400 hover:text-white hover:bg-[#1a2744]/50'}`}
          >{t}</button>
        ))}
      </div>

      {/* ─── Sort/Time Bar ─── */}
      <div className="flex items-center gap-3 text-[10px]">
        <span className="text-slate-500">זמן:</span>
        <button onClick={() => setTimeFilter(null)} className={`px-2 py-0.5 rounded-md transition-colors ${!timeFilter ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-400 hover:text-white'}`}>הכל</button>
        {TIME_FILTERS.map(tf => (
          <button key={tf.label} onClick={() => setTimeFilter(tf)} className={`px-2 py-0.5 rounded-md transition-colors ${timeFilter?.label === tf.label ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-400 hover:text-white'}`}>{tf.label}</button>
        ))}
        <span className="text-slate-700 mx-1">|</span>
        <span className="text-slate-500">מיון:</span>
        <button onClick={() => setSortBy('recent')} className={`px-2 py-0.5 rounded-md transition-colors ${sortBy === 'recent' ? 'bg-purple-500/15 text-purple-300' : 'text-slate-400 hover:text-white'}`}>עדכני</button>
        <button onClick={() => setSortBy('popular')} className={`px-2 py-0.5 rounded-md transition-colors ${sortBy === 'popular' ? 'bg-purple-500/15 text-purple-300' : 'text-slate-400 hover:text-white'}`}>פופולרי</button>
      </div>

      {/* ─── Cards Grid ─── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {filteredTweets.map((item, idx) => (
          <TweetCard key={idx} item={item} onClick={() => setFocusedIdx(idx)} />
        ))}
      </div>

      {filteredTweets.length === 0 && <p className="text-center text-sm text-slate-500 py-8">אין תוצאות</p>}

      {focusedIdx !== null && filteredTweets[focusedIdx] && (
        <FocusOverlay item={filteredTweets[focusedIdx]} onClose={() => setFocusedIdx(null)} />
      )}
    </div>
  );
}

// ─── Card ───

function TweetCard({ item, onClick }: { item: TweetItem; onClick: () => void }) {
  const text = extractText(item);
  const userName = extractUserName(item);
  const profileImg = extractProfileImage(item);
  const date = extractDateFormatted(item);
  const likes = extractLikes(item);
  const retweets = extractRetweets(item);

  return (
    <div
      onClick={onClick}
      className="rounded-xl overflow-hidden flex flex-col cursor-pointer transition-transform hover:scale-[1.02]"
      style={{ backgroundColor: 'rgba(26, 39, 68, 0.55)', border: '1px solid rgba(59, 130, 246, 0.08)', height: CARD_HEIGHT }}
    >
      <div className="flex-1 p-3.5 flex flex-col min-h-0 overflow-hidden">
        {/* User */}
        <div className="flex items-center gap-2 mb-2" dir="rtl">
          <img
            src={profileImg || DEFAULT_AVATAR}
            alt=""
            className="w-8 h-8 rounded-full border border-[rgba(59,130,246,0.2)] shrink-0 object-cover"
            onError={(e) => { (e.target as HTMLImageElement).src = DEFAULT_AVATAR; }}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium text-white truncate">{userName || 'משתמש'}</p>
            {date && <p className="text-[9px] text-slate-500">{date}</p>}
          </div>
        </div>

        {/* Text */}
        <p className="text-[13px] text-slate-200 leading-relaxed whitespace-pre-wrap line-clamp-5 flex-1" dir="auto">{text || '...'}</p>

        {/* Engagement — ALWAYS visible */}
        <div className="flex items-center gap-3 mt-2 text-[10px] text-slate-400 shrink-0 pt-1" style={{ borderTop: '1px solid rgba(59,130,246,0.05)' }}>
          <span>❤️ {fmtCount(likes)}</span>
          <span>🔁 {fmtCount(retweets)}</span>
        </div>
      </div>
    </div>
  );
}

// ─── Focus Overlay ───

function FocusOverlay({ item, onClose }: { item: TweetItem; onClose: () => void }) {
  // Close on Escape key
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const text = extractText(item);
  const userName = extractUserName(item);
  const profileImg = extractProfileImage(item);
  const date = extractDateFormatted(item);
  const likes = extractLikes(item);
  const retweets = extractRetweets(item);
  const replies = extractReplies(item);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center px-4" onClick={onClose}>
      <div className="absolute inset-0 bg-[#0a0e1a]/85 backdrop-blur-sm" />
      <div
        className="relative w-full max-w-lg max-h-[80vh] rounded-2xl overflow-hidden flex flex-col"
        style={{ backgroundColor: 'rgba(20, 30, 56, 0.98)', border: '1px solid rgba(59, 130, 246, 0.15)', boxShadow: '0 25px 50px rgba(0,0,0,0.5)' }}
        onClick={e => e.stopPropagation()}
      >
        <button onClick={onClose} className="absolute top-3 left-3 w-8 h-8 flex items-center justify-center rounded-full bg-slate-800/70 text-slate-400 hover:text-white hover:bg-slate-700 transition-colors z-10" aria-label="סגור">✕</button>
        <div className="flex-1 overflow-y-auto p-6">
          <div className="flex items-center gap-3 mb-4" dir="rtl">
            <img
              src={profileImg || DEFAULT_AVATAR}
              alt=""
              className="w-12 h-12 rounded-full border-2 border-[rgba(59,130,246,0.25)] object-cover"
              onError={(e) => { (e.target as HTMLImageElement).src = DEFAULT_AVATAR; }}
            />
            <div>
              <p className="text-base font-semibold text-white">{userName || 'משתמש'}</p>
              {date && <p className="text-[11px] text-slate-500">{date}</p>}
            </div>
          </div>
          <p className="text-base text-slate-200 leading-relaxed whitespace-pre-wrap mb-4" dir="auto">{text || '...'}</p>
          <div className="flex items-center gap-4 text-sm text-slate-400">
            <span>❤️ {fmtCount(likes)}</span>
            <span>🔁 {fmtCount(retweets)}</span>
            {replies > 0 && <span>💬 {fmtCount(replies)}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
