import React, { useState } from 'react';
import { BookOpen, BookmarkPlus, Check, Download, Lightbulb, Loader2, PenLine, Sparkles } from 'lucide-react';
import type { ArenaQuestion, QuestionLayers } from '../../types/b00';
import { loadCachedQuestionLayers, saveQuestionLayersToCache } from '../../utils/aiCache';
import { downloadQuestionsAnkiTsv } from '../../utils/questionAnki';
import { MathText } from '../MathText';

/** Thao tác trên một câu mà mọi màn hình giải đề đều cần. */
export interface QuestionActions {
  /** Câu đang có dòng chưa khắc phục trong Error Log. */
  loggedIds: ReadonlySet<string>;
  onLogQuestion: (question: ArenaQuestion, detail: string) => void;
  onNotify: (msg: string) => void;
}

interface ExplanationCardProps extends QuestionActions {
  question: ArenaQuestion;
  /** Kết quả chấm, ghi kèm khi lưu vào Error Log. */
  detail: string;
}

export const ExplanationCard: React.FC<ExplanationCardProps> = (props) => (
  // key: đổi câu thì đọc lại cache của câu mới
  <ExplanationCardBody key={props.question.id} {...props} />
);

const ExplanationCardBody: React.FC<ExplanationCardProps> = ({
  question,
  detail,
  loggedIds,
  onLogQuestion,
  onNotify,
}) => {
  const [aiLayers, setAiLayers] = useState<QuestionLayers>(
    () => loadCachedQuestionLayers()[question.id] ?? {}
  );
  const [loading, setLoading] = useState(false);

  // Nội dung biên soạn sẵn luôn thắng nội dung AI sinh
  const theoryCore = question.theoryCore || aiLayers.theoryCore;
  const memoryHack = question.memoryHack || aiLayers.memoryHack;
  const trapAlert = question.trapAlert || aiLayers.trapAlert;
  const missing = !theoryCore || !memoryHack || !trapAlert;
  const logged = loggedIds.has(question.id);

  const generate = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/question-layers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      const data = (await res.json()) as { layers?: QuestionLayers; error?: string };
      if (!res.ok || !data.layers) throw new Error(data.error || 'AI chưa trả về nội dung.');
      saveQuestionLayersToCache(question.id, data.layers);
      setAiLayers(data.layers);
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
        <MathText text={question.explanation} />
      </Layer>
      <Layer icon={<BookOpen />} title="Lý thuyết gốc">
        {theoryCore ? <MathText text={theoryCore} /> : emptyNote}
      </Layer>
      <Layer icon={<Lightbulb />} title="Hack nhớ nhanh" tone="bg-warn-soft">
        {memoryHack ? <MathText text={memoryHack} /> : emptyNote}
      </Layer>
      <Layer title="⚠️ Bẫy đề thi:" tone="bg-danger-soft" titleTone="text-danger-ink">
        {trapAlert ? <MathText text={trapAlert} /> : emptyNote}
      </Layer>

      <div className="px-4 py-3 flex flex-wrap items-center gap-2 bg-canvas">
        {missing && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void generate()}
            className="nb-btn nb-btn-primary px-3 text-sm disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? 'Đang sinh...' : 'AI sinh Hack nhớ & Bẫy'}
          </button>
        )}
        <button
          type="button"
          disabled={logged}
          onClick={() => onLogQuestion(question, detail)}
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
