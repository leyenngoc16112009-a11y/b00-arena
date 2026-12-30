import React, { useState } from 'react';
import { BookOpen, BookmarkPlus, Brain, Check, Clapperboard, Download, Lightbulb, Loader2, PenLine, Sparkles } from 'lucide-react';
import type { ArenaAnswer, ArenaQuestion, QuestionLayers } from '../../types/b00';
import { findQuestionTopic } from '../../data/cheatSheet';
import { loadCachedQuestionLayers } from '../../utils/aiCache';
import { NO_EXPLANATION } from '../../utils/examImport';
import { generateQuestionLayers, isMissingLayers } from '../../utils/questionLayers';
import type { PlannerLink } from '../../utils/studyPlanner';
import { downloadQuestionsAnkiTsv } from '../../utils/questionAnki';
import { MathText } from '../MathText';
import { RichText } from '../RichText';

/** Thao tác trên một câu mà mọi màn hình giải đề đều cần. */
export interface QuestionActions {
  /** Câu đang có dòng chưa khắc phục trong Error Log. */
  loggedIds: ReadonlySet<string>;
  onLogQuestion: (question: ArenaQuestion, detail: string, answer: ArenaAnswer) => void;
  onNotify: (msg: string) => void;
  /** Mở lý thuyết, video hoặc Feynman đúng chuyên đề của câu. */
  onOpenStudyLink: (link: PlannerLink) => void;
}

interface ExplanationCardProps extends QuestionActions {
  question: ArenaQuestion;
  /** Kết quả chấm, ghi kèm khi lưu vào Error Log. */
  detail: string;
  /** Bài làm ứng với `detail`. */
  answer: ArenaAnswer;
  /** Đang trong phòng thi: ẩn các lối rời sang khu vực khác. */
  inExam?: boolean;
}

export const ExplanationCard: React.FC<ExplanationCardProps> = (props) => (
  // key: đổi câu thì đọc lại cache của câu mới
  <ExplanationCardBody key={props.question.id} {...props} />
);

const ExplanationCardBody: React.FC<ExplanationCardProps> = ({
  question,
  detail,
  answer,
  inExam = false,
  loggedIds,
  onLogQuestion,
  onNotify,
  onOpenStudyLink,
}) => {
  const [aiLayers, setAiLayers] = useState<QuestionLayers>(
    () => loadCachedQuestionLayers()[question.id] ?? {}
  );
  const [loading, setLoading] = useState(false);

  // Nội dung biên soạn sẵn luôn thắng nội dung AI sinh
  const theoryCore = question.theoryCore || aiLayers.theoryCore;
  const memoryHack = question.memoryHack || aiLayers.memoryHack;
  const trapAlert = question.trapAlert || aiLayers.trapAlert;
  const noExplanation = question.explanation === NO_EXPLANATION;
  const missing = isMissingLayers(question, aiLayers);
  const logged = loggedIds.has(question.id);

  const generate = async () => {
    setLoading(true);
    try {
      setAiLayers(await generateQuestionLayers(question));
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Không kết nối được AI. Hãy thử lại.');
    } finally {
      setLoading(false);
    }
  };

  const emptyNote = <span className="text-ink-muted">Câu này chưa có nội dung.</span>;

  return (
    <section
      aria-label="Giải thích 4 tầng"
      className="nb-reading-zone !border !border-line rounded-lg overflow-hidden"
    >
      <Layer icon={<PenLine />} title="Lời giải chi tiết">
        {!(noExplanation && aiLayers.detailedSolution) && <RichText text={question.explanation} />}
        {aiLayers.detailedSolution && (
          <>
            {!noExplanation && <hr className="my-3 border-line" />}
            <RichText text={aiLayers.detailedSolution} />
            <span className="block mt-1 text-xs text-ink-muted">
              Lời giải do AI viết, hãy đối chiếu với đáp án của đề.
            </span>
          </>
        )}
      </Layer>
      <Layer icon={<BookOpen />} title="Lý thuyết gốc">
        {theoryCore ? <RichText text={theoryCore} /> : emptyNote}
      </Layer>
      <Layer icon={<Lightbulb />} title="Hack nhớ nhanh" tone="bg-warn-soft">
        {memoryHack ? <MathText text={memoryHack} /> : emptyNote}
      </Layer>
      <Layer title="⚠️ Bẫy đề thi:" tone="bg-danger-soft" titleTone="text-danger-ink">
        {trapAlert ? <MathText text={trapAlert} /> : emptyNote}
      </Layer>

      {!inExam && <StudyLinks question={question} onOpen={onOpenStudyLink} />}

      <div className="px-4 py-3 flex flex-wrap items-center gap-2 bg-canvas">
        {missing && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void generate()}
            className="nb-btn nb-btn-primary px-3 text-sm disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? 'Đang giải...' : 'AI giải chi tiết + Hack nhớ & Bẫy'}
          </button>
        )}
        <button
          type="button"
          disabled={logged}
          onClick={() => onLogQuestion(question, detail, answer)}
          className="nb-btn nb-btn-soft px-3 text-sm"
        >
          {logged ? <Check className="w-4 h-4" /> : <BookmarkPlus className="w-4 h-4" />}
          {logged ? 'Đã có trong Error Log' : 'Lưu vào Error Log'}
        </button>
        <button
          type="button"
          onClick={() =>
            downloadQuestionsAnkiTsv(
              [{ ...question, theoryCore, memoryHack, trapAlert }],
              question.topic
            )
          }
          className="nb-btn nb-btn-soft px-3 text-sm"
        >
          <Download className="w-4 h-4" />
          Xuất Anki (.tsv)
        </button>
        {(aiLayers.memoryHack || aiLayers.trapAlert) && !question.memoryHack && (
          <span className="text-xs text-ink-muted">
            Hack nhớ và Bẫy do AI sinh, hãy đối chiếu lại với sách.
          </span>
        )}
      </div>
    </section>
  );
};

/** Ba lối ôn lại đúng chuyên đề của câu. */
const StudyLinks: React.FC<{ question: ArenaQuestion; onOpen: (link: PlannerLink) => void }> = ({
  question,
  onOpen,
}) => {
  const topic = findQuestionTopic(question);
  const lessonId = topic?.lessonId;
  const { subject } = question;
  return (
    <div className="px-4 py-3 border-b border-line space-y-2">
      <p className="text-xs text-ink-muted">
        {topic ? `Ôn lại chuyên đề: ${topic.name}` : 'Câu này chưa khớp chuyên đề nào trong Syllabus'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() =>
            onOpen(
              topic
                ? { to: 'cheat', subject, chapter: topic.name, blurting: false }
                : { to: 'hacks', subject }
            )
          }
          className="nb-btn nb-btn-soft px-3 text-sm"
        >
          <BookOpen className="w-4 h-4" aria-hidden="true" />
          Ôn lý thuyết &amp; Bẫy tại Cheat Sheet Hub
        </button>
        {lessonId ? (
          <button
            type="button"
            onClick={() => onOpen({ to: 'micro', lessonId })}
            className="nb-btn nb-btn-soft px-3 text-sm"
          >
            <Clapperboard className="w-4 h-4" aria-hidden="true" />
            Xem Micro-Video chuyên đề này
          </button>
        ) : (
          <span className="inline-flex items-center px-3 min-h-[44px] text-sm text-ink-muted">
            Chuyên đề này chưa có Micro-Video
          </span>
        )}
        <button
          type="button"
          onClick={() => onOpen({ to: 'feynman', subject, topic: topic?.name ?? question.topic })}
          className="nb-btn nb-btn-soft px-3 text-sm"
        >
          <Brain className="w-4 h-4" aria-hidden="true" />
          Ôn sâu Feynman
        </button>
      </div>
    </div>
  );
};

const Layer: React.FC<{
  icon?: React.ReactElement;
  title: string;
  tone?: string;
  titleTone?: string;
  children: React.ReactNode;
}> = ({ icon, title, tone = 'bg-surface', titleTone = 'text-ink', children }) => (
  <div className={`px-4 py-3.5 border-b border-line ${tone}`}>
    <h3 className={`flex items-center gap-2 text-sm font-bold ${titleTone}`}>
      {icon && (
        <span aria-hidden="true" className="[&>svg]:w-4 [&>svg]:h-4">
          {icon}
        </span>
      )}
      {title}
    </h3>
    <div className="mt-1 text-base leading-[1.7] text-ink whitespace-pre-line">{children}</div>
  </div>
);
