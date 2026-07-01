import OpenAI from 'openai';
import { pool } from '../db/index.js';
import type { SuggestedPrompt, SystemPrompt } from '@omnis/shared';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || '',
});

const MIN_REPORTS_FOR_HISTORICAL = 3; // Need at least 3 reports to use historical data

/**
 * Suggests a system prompt for a new chat room in a given sub-topic.
 *
 * DESIGN PHILOSOPHY:
 * - Prompts should encourage THINKING, not just agreement
 * - Include open-ended questions, dilemmas, and counterpoints
 * - Frame discussions constructively (aligned with AI Mediator principles)
 * - No authority bias: questions don't assume one "correct" answer
 *
 * DATA-DRIVEN:
 * - Reads historical summary reports for the sub-topic
 * - Identifies recurring themes, unresolved dilemmas, and consensus gaps
 * - Generates prompts that push the discussion forward from where it left off
 *
 * FALLBACK:
 * - When insufficient historical data exists (< 3 reports), generates
 *   a generic prompt based on constructive discussion principles
 */
export async function suggestPrompt(subTopicId: string): Promise<SuggestedPrompt> {
  // Fetch historical data for this sub-topic
  const historyResult = await pool.query(
    `SELECT conclusions, consensus_level
     FROM summary_reports
     WHERE sub_topic_id = $1
     ORDER BY created_at DESC
     LIMIT 10`,
    [subTopicId]
  );

  // Get sub-topic name for context
  const topicResult = await pool.query(
    `SELECT sub.name as sub_topic_name, st.name as super_topic_name
     FROM sub_topics sub
     JOIN super_topics st ON sub.super_topic_id = st.id
     WHERE sub.id = $1`,
    [subTopicId]
  );

  const subTopicName = topicResult.rows[0]?.sub_topic_name || 'נושא לא ידוע';
  const superTopicName = topicResult.rows[0]?.super_topic_name || '';

  const hasEnoughHistory = historyResult.rows.length >= MIN_REPORTS_FOR_HISTORICAL;

  if (hasEnoughHistory) {
    return generateHistoricalSuggestion(subTopicId, subTopicName, superTopicName, historyResult.rows);
  }

  return generateGenericSuggestion(subTopicName, superTopicName);
}


/**
 * Generates a prompt based on historical discussion data.
 * Uses past conclusions and consensus levels to create a prompt
 * that pushes the conversation forward.
 */
async function generateHistoricalSuggestion(
  _subTopicId: string,
  subTopicName: string,
  superTopicName: string,
  reports: Array<{ conclusions: string | string[]; consensus_level: number }>
): Promise<SuggestedPrompt> {
  // Extract conclusions from reports
  const allConclusions: string[] = [];
  let avgConsensus = 0;

  for (const report of reports) {
    const conclusions = typeof report.conclusions === 'string'
      ? JSON.parse(report.conclusions) as string[]
      : report.conclusions;
    allConclusions.push(...conclusions);
    avgConsensus += (report.consensus_level || 50);
  }
  avgConsensus = avgConsensus / reports.length;

  // Calculate confidence based on amount of data
  const confidence = Math.min(reports.length / 10, 0.95); // Max 0.95

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4',
      temperature: 0.5,
      max_tokens: 800,
      messages: [
        {
          role: 'system',
          content: `You are a discussion facilitator for an anonymous debate platform.
Generate a system prompt (נקודות מוצא לדיון) for a new discussion room.

PRINCIPLES:
1. Encourage DEEP THINKING — not just agreement or disagreement
2. Include open-ended questions that challenge assumptions
3. Present dilemmas and counterpoints to explore
4. Frame constructively — no leading questions, no assumed "correct" answers
5. Write in Hebrew
6. Generate 3-5 clauses (sections), each 1-3 lines

TOPIC CONTEXT:
- Super topic: ${superTopicName}
- Sub topic: ${subTopicName}
- Average consensus from past discussions: ${Math.round(avgConsensus)}%
- ${avgConsensus < 40 ? 'Note: This topic is highly polarized — frame for bridge-building' : ''}
- ${avgConsensus > 70 ? 'Note: High consensus exists — encourage challenging the mainstream view' : ''}

PAST DISCUSSION INSIGHTS (use to push the conversation forward):
${allConclusions.slice(0, 15).map(c => `- ${c}`).join('\n')}

OUTPUT FORMAT:
Return ONLY a JSON object:
{"clauses": [{"content": "clause text"}, ...]}
Each clause should be a discussion point, question, or framing principle.`,
        },
        {
          role: 'user',
          content: `Generate a system prompt for a new discussion about "${subTopicName}" that will encourage deep, constructive thinking.`,
        },
      ],
    });

    const text = response.choices[0]?.message?.content?.trim();
    if (!text) {
      return generateGenericSuggestion(subTopicName, superTopicName);
    }

    const parsed = JSON.parse(text) as SystemPrompt;

    // Validate structure
    if (!parsed.clauses || parsed.clauses.length < 1 || parsed.clauses.length > 5) {
      return generateGenericSuggestion(subTopicName, superTopicName);
    }

    return {
      prompt: { clauses: parsed.clauses.slice(0, 5) },
      basedOn: 'historical_data',
      confidence,
      reasoning: `מבוסס על ${reports.length} דיונים קודמים בנושא. רמת קונצנזוס ממוצעת: ${Math.round(avgConsensus)}%.`,
    };
  } catch {
    return generateGenericSuggestion(subTopicName, superTopicName);
  }
}

/**
 * Generates a generic prompt based on constructive discussion principles.
 * Used when there isn't enough historical data for the sub-topic.
 */
function generateGenericSuggestion(
  subTopicName: string,
  superTopicName: string
): SuggestedPrompt {
  return {
    prompt: {
      clauses: [
        { content: `נושא הדיון: ${subTopicName} (${superTopicName}). מטרת הדיון היא לבחון את הנושא ממגוון זוויות.` },
        { content: 'כל משתתף/ת מוזמנ/ת לשתף נקודת מבט ייחודית. אין תשובות "נכונות" או "שגויות" — יש נקודות מבט שונות.' },
        { content: 'נסו לאתגר הנחות יסוד: מה קורה אם ההנחה הבסיסית שלי שגויה? אילו ראיות יכולות לשנות את דעתי?' },
        { content: 'שימו לב לא רק למה שאתם חושבים, אלא גם למה שאתם לא יודעים. אי-ודאות היא חלק לגיטימי מהדיון.' },
        { content: 'המטרה: להגיע לתובנות חדשות שאף אחד מהמשתתפים לא היה מגיע אליהן לבד.' },
      ],
    },
    basedOn: 'generic_principles',
    confidence: 0.3,
    reasoning: 'אין מספיק דיונים קודמים בנושא זה. ההצעה מבוססת על עקרונות דיון קונסטרוקטיבי.',
  };
}

export { MIN_REPORTS_FOR_HISTORICAL };
