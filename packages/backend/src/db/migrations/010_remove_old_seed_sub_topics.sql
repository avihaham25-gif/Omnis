-- 010_remove_old_seed_sub_topics.sql
-- Remove old seed sub_topics from migration 002 that are causing misclassification.
-- These sub_topics had names like "סכסוך ישראל-פלסטין" and were being used as defaults.
-- Rooms should only be created under user-selected sub_topics via the resolve-topic flow.

-- Only delete sub_topics that have NO active chat_rooms referencing them
-- (to avoid FK constraint violations)
DELETE FROM sub_topics
WHERE id IN (
  'b1000000-0000-0000-0000-000000000001', -- סכסוך ישראל-פלסטין
  'b1000000-0000-0000-0000-000000000002', -- מלחמת רוסיה-אוקראינה
  'b1000000-0000-0000-0000-000000000003', -- יחסי סין-ארה"ב
  'b1000000-0000-0000-0000-000000000004', -- חיסונים ובריאות הציבור
  'b1000000-0000-0000-0000-000000000005', -- בינה מלאכותית ברפואה
  'b1000000-0000-0000-0000-000000000006', -- בריאות הנפש בעידן הדיגיטלי
  'b1000000-0000-0000-0000-000000000007', -- מטבעות דיגיטליים
  'b1000000-0000-0000-0000-000000000008', -- אי-שוויון כלכלי
  'b1000000-0000-0000-0000-000000000009', -- הכנסה בסיסית אוניברסלית
  'b1000000-0000-0000-0000-000000000010', -- בינה מלאכותית ואתיקה
  'b1000000-0000-0000-0000-000000000011', -- פרטיות דיגיטלית
  'b1000000-0000-0000-0000-000000000012', -- אוטומציה ותעסוקה
  'b1000000-0000-0000-0000-000000000013', -- חינוך בעידן ה-AI
  'b1000000-0000-0000-0000-000000000014', -- שוויון מגדרי
  'b1000000-0000-0000-0000-000000000015'  -- הגירה וזהות לאומית
)
AND NOT EXISTS (
  SELECT 1 FROM chat_rooms cr
  WHERE cr.sub_topic_id = sub_topics.id AND cr.status != 'closed'
);
