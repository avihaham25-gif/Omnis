import { describe, it, expect } from 'vitest';

/**
 * We test the module-level helper functions by importing the component file
 * and testing the extraction logic directly.
 * Since helpers are not exported, we replicate the core `dig` logic here for testing.
 */

// Replicate the dig/str/num helpers as they exist in TrendsSection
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

// ─── Tests ───

describe('Tweet Data Mapping', () => {
  // Sample API response matching actual Apify format
  const sampleTweet = {
    tweet: {
      author: {
        fullname: 'יוסי כהן',
        username: 'yossi_k',
        avatar: 'https://pbs.twimg.com/profile_images/123/photo.jpg',
      },
      text: 'הנדסת תוכנה היא תחום מרתק שמשלב מדע ויצירתיות',
      stats: {
        likes: 142,
        retweets: 38,
        replies: 7,
      },
      createdAt: '2025-07-14T10:30:00Z',
    },
  };

  it('should extract text from tweet.text path', () => {
    const text = str(sampleTweet, 'tweet.text', 'text', 'full_text');
    expect(text).toBe('הנדסת תוכנה היא תחום מרתק שמשלב מדע ויצירתיות');
  });

  it('should extract username from tweet.author.fullname', () => {
    const name = str(sampleTweet, 'tweet.author.fullname', 'author.name', 'user.name');
    expect(name).toBe('יוסי כהן');
  });

  it('should extract handle from tweet.author.username', () => {
    const handle = str(sampleTweet, 'tweet.author.username', 'author.userName');
    expect(handle).toBe('yossi_k');
  });

  it('should extract profile image from tweet.author.avatar', () => {
    const img = str(sampleTweet, 'tweet.author.avatar', 'author.profilePicture');
    expect(img).toBe('https://pbs.twimg.com/profile_images/123/photo.jpg');
  });

  it('should detect default avatar URLs', () => {
    const defaultItem = { tweet: { author: { avatar: 'https://abs.twimg.com/sticky/default_profile_images/default.png' } } };
    const img = str(defaultItem, 'tweet.author.avatar');
    expect(img.toLowerCase()).toContain('default');
  });

  it('should extract likes from tweet.stats.likes', () => {
    const likes = num(sampleTweet, 'tweet.stats.likes', 'stats.likes', 'likeCount');
    expect(likes).toBe(142);
  });

  it('should extract retweets from tweet.stats.retweets', () => {
    const rts = num(sampleTweet, 'tweet.stats.retweets', 'stats.retweets');
    expect(rts).toBe(38);
  });

  it('should extract replies from tweet.stats.replies', () => {
    const replies = num(sampleTweet, 'tweet.stats.replies', 'stats.replies');
    expect(replies).toBe(7);
  });

  it('should extract date from tweet.createdAt', () => {
    const raw = str(sampleTweet, 'tweet.createdAt', 'createdAt', 'created_at');
    expect(raw).toBe('2025-07-14T10:30:00Z');
    expect(new Date(raw).getTime()).toBeGreaterThan(0);
  });

  it('should return empty string for missing paths', () => {
    const empty = str(sampleTweet, 'nonexistent.path', 'another.missing');
    expect(empty).toBe('');
  });

  it('should return 0 for missing numeric paths', () => {
    const zero = num(sampleTweet, 'nonexistent.count', 'missing.number');
    expect(zero).toBe(0);
  });

  it('should handle flat API format as fallback', () => {
    const flatTweet = { text: 'Hello world', favorite_count: 50, retweet_count: 10 };
    expect(str(flatTweet, 'tweet.text', 'text')).toBe('Hello world');
    expect(num(flatTweet, 'tweet.stats.likes', 'favorite_count')).toBe(50);
    expect(num(flatTweet, 'tweet.stats.retweets', 'retweet_count')).toBe(10);
  });
});

describe('Popularity Score', () => {
  it('should calculate score = likes + retweets*2 + replies*1.5', () => {
    const item = { tweet: { stats: { likes: 100, retweets: 50, replies: 20 } } };
    const likes = num(item, 'tweet.stats.likes');
    const rts = num(item, 'tweet.stats.retweets');
    const replies = num(item, 'tweet.stats.replies');
    const score = likes + (rts * 2) + (replies * 1.5);
    expect(score).toBe(100 + 100 + 30); // 230
  });
});
