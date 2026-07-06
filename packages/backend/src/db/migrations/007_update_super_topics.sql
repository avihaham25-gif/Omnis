-- 007_update_super_topics.sql
-- Add new standardized super_topic categories.
-- IMPORTANT: Does NOT delete old super_topics to avoid CASCADE deletion of reports and sub_topics.

-- Insert new standardized categories (if they don't already exist)
INSERT INTO super_topics (id, name, color) VALUES
  ('a2000000-0000-0000-0000-000000000001', 'מדעי הטבע והחיים', '#10b981'),
  ('a2000000-0000-0000-0000-000000000002', 'מתמטיקה ולוגיקה', '#6366f1'),
  ('a2000000-0000-0000-0000-000000000003', 'הנדסה וטכנולוגיה', '#8b5cf6'),
  ('a2000000-0000-0000-0000-000000000004', 'מדעי הרפואה והבריאות', '#ef4444'),
  ('a2000000-0000-0000-0000-000000000005', 'פסיכולוגיה ומדעי הקוגניציה', '#f59e0b'),
  ('a2000000-0000-0000-0000-000000000006', 'מדעי החברה', '#ec4899'),
  ('a2000000-0000-0000-0000-000000000007', 'כלכלה וניהול', '#14b8a6'),
  ('a2000000-0000-0000-0000-000000000008', 'מדעי המדינה וגיאופוליטיקה', '#f97316'),
  ('a2000000-0000-0000-0000-000000000009', 'מדעי הרוח', '#a855f7'),
  ('a2000000-0000-0000-0000-000000000010', 'מדעי הסביבה והקיימות', '#22c55e'),
  ('a2000000-0000-0000-0000-000000000011', 'אומנויות יישומיות ועיצוב', '#e11d48')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, color = EXCLUDED.color;

-- Reassign existing sub_topics from old super_topics to the closest new category:
-- גיאופוליטיקה → מדעי המדינה וגיאופוליטיקה
UPDATE sub_topics SET super_topic_id = 'a2000000-0000-0000-0000-000000000008'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000001';

-- רפואה → מדעי הרפואה והבריאות
UPDATE sub_topics SET super_topic_id = 'a2000000-0000-0000-0000-000000000004'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000002';

-- כלכלה → כלכלה וניהול
UPDATE sub_topics SET super_topic_id = 'a2000000-0000-0000-0000-000000000007'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000003';

-- טכנולוגיה → הנדסה וטכנולוגיה
UPDATE sub_topics SET super_topic_id = 'a2000000-0000-0000-0000-000000000003'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000004';

-- חברה → מדעי החברה
UPDATE sub_topics SET super_topic_id = 'a2000000-0000-0000-0000-000000000006'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000005';

-- Also update summary_reports that reference old super_topic_ids directly
UPDATE summary_reports SET super_topic_id = 'a2000000-0000-0000-0000-000000000008'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000001';

UPDATE summary_reports SET super_topic_id = 'a2000000-0000-0000-0000-000000000004'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000002';

UPDATE summary_reports SET super_topic_id = 'a2000000-0000-0000-0000-000000000007'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000003';

UPDATE summary_reports SET super_topic_id = 'a2000000-0000-0000-0000-000000000003'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000004';

UPDATE summary_reports SET super_topic_id = 'a2000000-0000-0000-0000-000000000006'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000005';

-- Now safe to remove old super_topics (no more FK references)
DELETE FROM super_topics WHERE id IN (
  'a1000000-0000-0000-0000-000000000001',
  'a1000000-0000-0000-0000-000000000002',
  'a1000000-0000-0000-0000-000000000003',
  'a1000000-0000-0000-0000-000000000004',
  'a1000000-0000-0000-0000-000000000005'
);
