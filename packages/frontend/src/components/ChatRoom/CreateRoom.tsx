import { useState, useMemo } from 'react';

const TOPICS: Array<{ name: string; description: string; subTopicExamples: string[] }> = [
  { name: 'מדעי הטבע והחיים', description: 'חקר היקום, חוקי הפיזיקה, הכימיה, הביולוגיה והתהליכים הביולוגיים', subTopicExamples: ['תורת היחסות והשלכותיה', 'אבולוציה של מיקרואורגניזמים', 'מכניקת הקוונטים בחיי היומיום', 'מקורות האנרגיה ביקום'] },
  { name: 'מתמטיקה ולוגיקה', description: 'חקר המספרים, המבנים המופשטים, שיטות החישוב והוכחות פורמליות', subTopicExamples: ['אינסוף ופרדוקסים', 'תורת המשחקים בקבלת החלטות', 'הוכחות מתמטיות והאינטואיציה', 'גבולות החישוביות'] },
  { name: 'הנדסה וטכנולוגיה', description: 'יישום המדע ליצירת כלים, מערכות, תוכנה ותשתית פיזית', subTopicExamples: ['השפעת AI על שוק העבודה', 'אתגרי אבטחת סייבר', 'עתיד התחבורה האוטונומית', 'אתיקה בפיתוח תוכנה'] },
  { name: 'מדעי הרפואה והבריאות', description: 'חקר גוף האדם, מחלות, מניעה, טיפול ושיפור איכות החיים הביולוגית', subTopicExamples: ['רפואה מותאמת אישית', 'השפעת מתח על המערכת החיסונית', 'עתיד הריפוי הגנטי', 'מניעה לעומת טיפול'] },
  { name: 'פסיכולוגיה ומדעי הקוגניציה', description: 'חקר הנפש, ההתנהגות, המודעות ותהליכי הלמידה והחשיבה', subTopicExamples: ['הטיות קוגניטיביות בקבלת החלטות', 'מודעות עצמית ובינה מלאכותית', 'תהליכי למידה במבוגרים', 'השפעת רשתות חברתיות על הנפש'] },
  { name: 'מדעי החברה', description: 'חקר יחסי הגומלין בין בני אדם, מבנים חברתיים, תרבות, אתנוגרפיה ודמוגרפיה', subTopicExamples: ['פערים דיגיטליים בחברה', 'השפעת הגלובליזציה על תרבויות מקומיות', 'דינמיקה חברתית ברשתות', 'ניידות חברתית ומוביליות'] },
  { name: 'כלכלה וניהול', description: 'חקר ייצור, צריכה, הפצת משאבים, מסחר ומערכות פיננסיות', subTopicExamples: ['כלכלה מעגלית וקיימות', 'עתיד המטבעות הדיגיטליים', 'אי-שוויון כלכלי גלובלי', 'ניהול משברים כלכליים'] },
  { name: 'מדעי המדינה וגיאופוליטיקה', description: 'חקר השלטון, מוסדות ציבוריים, יחסים בינלאומיים, משפט וביטחון', subTopicExamples: ['דמוקרטיה בעידן הדיגיטלי', 'מאזן כוחות גלובלי', 'זכויות פרטיות מול ביטחון', 'עתיד המוסדות הבינלאומיים'] },
  { name: 'מדעי הרוח', description: 'חקר ההיסטוריה, הפילוסופיה, האתיקה, הדת, האמנות והספרות', subTopicExamples: ['אתיקה של בינה מלאכותית', 'פילוסופיה של המודעות', 'השפעת הטכנולוגיה על האמנות', 'לקחים היסטוריים לעידן הנוכחי'] },
  { name: 'מדעי הסביבה והקיימות', description: 'חקר האינטראקציה בין האנושות למערכות כדור הארץ, משאבי טבע ואקלים', subTopicExamples: ['משבר האקלים ופתרונות', 'אנרגיה מתחדשת לעומת גרעינית', 'ביודיברסיטי ושמירת מינים', 'צריכה אחראית ומיחזור'] },
  { name: 'אומנויות יישומיות ועיצוב', description: 'הפרקטיקה היצירתית — אדריכלות, עיצוב תעשייתי, אמנות חזותית', subTopicExamples: ['עיצוב ממוקד משתמש', 'אדריכלות ירוקה ובת-קיימא', 'AI כשותף יצירתי', 'עתיד הדפסת התלת-ממד'] },
];

interface CreateRoomProps {
  subTopicId: string;
  suggestedPrompt?: { clauses: { content: string }[] };
  onSubmit: (prompt: { clauses: { content: string }[] }, topic: string, subTopic: string) => void;
  onCancel: () => void;
}

type Step = 'topic' | 'prompt';

/**
 * Room Creation Flow — two-step wizard.
 */
export function CreateRoom({ subTopicId, suggestedPrompt, onSubmit, onCancel }: CreateRoomProps) {
  const [step, setStep] = useState<Step>('topic');
  const [selectedTopic, setSelectedTopic] = useState('');
  const [subTopicName, setSubTopicName] = useState('');
  const [promptText, setPromptText] = useState('');

  const selectedTopicData = TOPICS.find(t => t.name === selectedTopic);

  // Dynamic random placeholder for sub-topic input based on selected topic
  const subTopicPlaceholder = useMemo(() => {
    if (!selectedTopicData) return 'בחר נושא כללי תחילה...';
    const examples = selectedTopicData.subTopicExamples;
    const randomExample = examples[Math.floor(Math.random() * examples.length)];
    return `למשל: ${randomExample}`;
  }, [selectedTopic]);

  const handleNext = () => {
    if (!selectedTopic || !subTopicName.trim()) return;
    setStep('prompt');
  };

  const handleCreate = () => {
    const lines = promptText.split('\n').filter(l => l.trim().length > 0);
    if (lines.length === 0) return;
    const clauses = lines.slice(0, 5).map(content => ({ content: content.trim() }));
    onSubmit({ clauses }, selectedTopic, subTopicName.trim());
  };

  // Step 1: Topic selection
  if (step === 'topic') {
    return (
      <div className="card p-6 max-w-lg mx-auto w-full">
        <h2 className="text-lg font-semibold text-accent-bright mb-6">צ׳אט חדש — בחירת נושא</h2>

        <div className="mb-4">
          <label className="block text-sm text-accent-muted mb-2">נושא כללי:</label>
          <div className="max-h-[240px] overflow-y-auto rounded-lg border border-charcoal-50/30 bg-charcoal-50">
            {TOPICS.map((topic) => (
              <button
                key={topic.name}
                onClick={() => setSelectedTopic(topic.name)}
                className={`w-full text-right px-3 py-2.5 border-b border-charcoal-50/20 last:border-b-0
                  transition-colors ${selectedTopic === topic.name
                    ? 'bg-surface-light border-r-2 border-r-accent-dim'
                    : 'hover:bg-surface-hover'}`}
              >
                <span className="block text-sm text-accent">{topic.name}</span>
                <span className="block text-[11px] text-accent-dim/70 mt-0.5 leading-relaxed">
                  ({topic.description})
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="mb-6">
          <label htmlFor="subtopic-input" className="block text-sm text-accent-muted mb-2">
            תת-נושא (טקסט חופשי):
          </label>
          <input
            id="subtopic-input"
            type="text"
            value={subTopicName}
            onChange={(e) => setSubTopicName(e.target.value)}
            placeholder={subTopicPlaceholder}
            className="w-full bg-charcoal-50 text-accent text-sm rounded-lg px-3 py-2.5
                       border border-charcoal-50/30 placeholder:text-accent-dim
                       focus:border-accent-dim focus:outline-none"
          />
        </div>

        <div className="flex gap-3 justify-end border-t border-charcoal-50/20 pt-4">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm text-accent-muted hover:text-accent transition-colors"
          >
            ביטול
          </button>
          <button
            onClick={handleNext}
            disabled={!selectedTopic || !subTopicName.trim()}
            className="px-4 py-2 text-sm font-medium bg-surface-light text-accent-bright rounded-lg
                       hover:bg-surface-hover disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            הבא →
          </button>
        </div>
      </div>
    );
  }

  // Step 2: System Prompt definition
  return (
    <div className="card p-6 max-w-lg mx-auto w-full">
      <h2 className="text-lg font-semibold text-accent-bright mb-2">הגדרת נקודות מוצא לדיון</h2>
      <p className="text-xs text-accent-dim mb-1">
        {selectedTopic} › {subTopicName}
      </p>
      {selectedTopicData && (
        <p className="text-[10px] text-accent-dim/60 mb-4">
          ({selectedTopicData.description})
        </p>
      )}
      <p className="text-sm text-accent-muted mb-4">
        רשום עד 5 נקודות — רעיונות לדיון, שאלות מנחות או נקודות מוצא לדיון.
        <br />
        <span className="text-accent-dim">(כל שורה = סעיף אחד)</span>
      </p>

      <textarea
        value={promptText}
        onChange={(e) => setPromptText(e.target.value)}
        placeholder={"מהו הקונצנזוס המחקרי לגבי תת-הנושא?\nמהן נקודות היסוד ממנו הדיון יתחיל?\nמהם המנגנונים המרכזיים שמשפיעים על התופעה?\nאילו חלופות ניתן להציע לגישה הקיימת?\nמה הנתונים האמפיריים התומכים בכל עמדה?"}
        rows={7}
        className="w-full bg-charcoal-50 text-accent text-sm rounded-lg px-4 py-3
                   border border-charcoal-50/30 resize-none
                   placeholder:text-accent-dim focus:border-accent-dim focus:outline-none
                   leading-relaxed"
        aria-label="נקודות מוצא לדיון"
      />

      <p className="text-[10px] text-accent-dim mt-2 mb-4">
        {promptText.split('\n').filter(l => l.trim()).length}/5 סעיפים
      </p>

      <div className="flex gap-3 justify-between border-t border-charcoal-50/20 pt-4">
        <button
          onClick={() => setStep('topic')}
          className="px-4 py-2 text-sm text-accent-muted hover:text-accent transition-colors"
        >
          ← חזרה
        </button>
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm text-accent-muted hover:text-accent transition-colors"
          >
            ביטול
          </button>
          <button
            onClick={handleCreate}
            disabled={!promptText.trim()}
            className="px-4 py-2 text-sm font-medium bg-surface-light text-accent-bright rounded-lg
                       hover:bg-surface-hover disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            צור חדר חדש
          </button>
        </div>
      </div>
    </div>
  );
}
