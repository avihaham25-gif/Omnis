-- 008_verify_and_fix_data.sql
-- DIAGNOSTIC + IMMEDIATE FIX: Ensure super_topics and sub_topics exist so reports can be saved.

-- Step 1: Ensure super_topics exist (insert if empty/missing)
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
ON CONFLICT (id) DO NOTHING;

-- Step 2: Ensure at least one sub_topic exists per super_topic for testing
-- (Only inserts if a default sub_topic doesn't already exist for each super_topic)
INSERT INTO sub_topics (id, super_topic_id, name, consensus_level) VALUES
  ('c2000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 'ביולוגיה כללית', 0.5),
  ('c2000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000002', 'לוגיקה יישומית', 0.5),
  ('c2000000-0000-0000-0000-000000000003', 'a2000000-0000-0000-0000-000000000003', 'בינה מלאכותית', 0.5),
  ('c2000000-0000-0000-0000-000000000004', 'a2000000-0000-0000-0000-000000000004', 'בריאות הציבור', 0.5),
  ('c2000000-0000-0000-0000-000000000005', 'a2000000-0000-0000-0000-000000000005', 'קוגניציה ולמידה', 0.5),
  ('c2000000-0000-0000-0000-000000000006', 'a2000000-0000-0000-0000-000000000006', 'סוציולוגיה', 0.5),
  ('c2000000-0000-0000-0000-000000000007', 'a2000000-0000-0000-0000-000000000007', 'ניהול עסקי', 0.5),
  ('c2000000-0000-0000-0000-000000000008', 'a2000000-0000-0000-0000-000000000008', 'יחסים בינלאומיים', 0.5),
  ('c2000000-0000-0000-0000-000000000009', 'a2000000-0000-0000-0000-000000000009', 'פילוסופיה', 0.5),
  ('c2000000-0000-0000-0000-000000000010', 'a2000000-0000-0000-0000-000000000010', 'שינויי אקלים', 0.5),
  ('c2000000-0000-0000-0000-000000000011', 'a2000000-0000-0000-0000-000000000011', 'עיצוב גרפי', 0.5)
ON CONFLICT (id) DO NOTHING;

-- Step 3: Reassign any orphaned sub_topics from old super_topics to closest new category
-- (safe — does nothing if old super_topics don't exist)
UPDATE sub_topics SET super_topic_id = 'a2000000-0000-0000-0000-000000000008'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000001' AND EXISTS (SELECT 1 FROM super_topics WHERE id = 'a2000000-0000-0000-0000-000000000008');
UPDATE sub_topics SET super_topic_id = 'a2000000-0000-0000-0000-000000000004'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000002' AND EXISTS (SELECT 1 FROM super_topics WHERE id = 'a2000000-0000-0000-0000-000000000004');
UPDATE sub_topics SET super_topic_id = 'a2000000-0000-0000-0000-000000000007'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000003' AND EXISTS (SELECT 1 FROM super_topics WHERE id = 'a2000000-0000-0000-0000-000000000007');
UPDATE sub_topics SET super_topic_id = 'a2000000-0000-0000-0000-000000000003'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000004' AND EXISTS (SELECT 1 FROM super_topics WHERE id = 'a2000000-0000-0000-0000-000000000003');
UPDATE sub_topics SET super_topic_id = 'a2000000-0000-0000-0000-000000000006'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000005' AND EXISTS (SELECT 1 FROM super_topics WHERE id = 'a2000000-0000-0000-0000-000000000006');

-- Step 4: Same for orphaned summary_reports
UPDATE summary_reports SET super_topic_id = 'a2000000-0000-0000-0000-000000000008'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000001' AND EXISTS (SELECT 1 FROM super_topics WHERE id = 'a2000000-0000-0000-0000-000000000008');
UPDATE summary_reports SET super_topic_id = 'a2000000-0000-0000-0000-000000000004'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000002' AND EXISTS (SELECT 1 FROM super_topics WHERE id = 'a2000000-0000-0000-0000-000000000004');
UPDATE summary_reports SET super_topic_id = 'a2000000-0000-0000-0000-000000000007'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000003' AND EXISTS (SELECT 1 FROM super_topics WHERE id = 'a2000000-0000-0000-0000-000000000007');
UPDATE summary_reports SET super_topic_id = 'a2000000-0000-0000-0000-000000000003'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000004' AND EXISTS (SELECT 1 FROM super_topics WHERE id = 'a2000000-0000-0000-0000-000000000003');
UPDATE summary_reports SET super_topic_id = 'a2000000-0000-0000-0000-000000000006'
  WHERE super_topic_id = 'a1000000-0000-0000-0000-000000000005' AND EXISTS (SELECT 1 FROM super_topics WHERE id = 'a2000000-0000-0000-0000-000000000006');
