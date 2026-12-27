import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ClipboardPaste,
  Copy,
  FileJson,
  FileUp,
  Loader2,
  Play,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ArenaQuestion, B00Subject } from '../../types/b00';
import {
  FORMAT_LABELS,
  SUBJECT_FILTERS,
  type SubjectFilter,
} from '../../data/arenaPresets';
import {
  GEMINI_PRO_APP_URL,
  MAX_EXAM_FILE_BYTES,
  summarizeQuestionFormats,
} from '../../utils/aiCache';
import {
  buildExamJsonExtractPrompt,
  getDraftIssues,
  normalizeExamItems,
  parseExamJson,
  type ExamDraft,
  type ParsedExam,
} from '../../utils/examImport';
import { copyTextSafe } from '../../utils/textHelpers';
import { DraftEditor } from './DraftEditor';

type ImportFlow = 'media' | 'json' | 'text';

const FLOWS: { id: ImportFlow; title: string; note: string; icon: React.ReactElement }[] = [
  { id: 'media', title: 'PDF / Ảnh đề', note: 'AI đọc và tách câu', icon: <FileUp /> },
  { id: 'json', title: 'JSON', note: 'Không cần AI trong app', icon: <FileJson /> },
  { id: 'text', title: 'Dán văn bản', note: 'AI tách câu, gắn chương', icon: <ClipboardPaste /> },
];

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

/** Bản nháp chưa lưu được giữ khi chuyển tab, để không phải gọi AI lại. */
const DRAFT_KEY = 'b00_exam_drafts_v1';

function loadDraft(): { title: string; drafts: ExamDraft[] } {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? 'null');
    if (saved && Array.isArray(saved.drafts)) return saved;
  } catch {
    // Bản nháp hỏng thì bắt đầu lại
  }
  return { title: '', drafts: [] };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Không đọc được tệp "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export interface ExamSet {
  title: string;
  count: number;
}

interface AddExamPanelProps {
  examSets: ExamSet[];
  /** Số câu còn thêm được trước khi ngân hàng đầy. */
  freeSlots: number;
  onSave: (items: ArenaQuestion[]) => void;
  onDeleteExam: (title: string) => void;
  onOpenExam: (title: string, mode: 'practice' | 'exam') => void;
  onNotify: (msg: string) => void;
}

export const AddExamPanel: React.FC<AddExamPanelProps> = ({
  examSets,
  freeSlots,
  onSave,
  onDeleteExam,
  onOpenExam,
  onNotify,
}) => {
  const [flow, setFlow] = useState<ImportFlow>('media');
  const [subject, setSubject] = useState<SubjectFilter>('Tất cả');
  const [{ title, drafts }, setDraft] = useState(loadDraft);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [rawText, setRawText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ title, drafts }));
    } catch {
      // Hết quota: bản nháp chỉ còn trong bộ nhớ
    }
  }, [title, drafts]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const fallbackSubject: B00Subject = subject === 'Tất cả' ? 'Hóa học' : subject;

  /** Trả về false nếu không có câu nào. */
  const addParsed = (parsed: ParsedExam, fallbackTitle: string): boolean => {
    if (parsed.drafts.length === 0) {
      setError('Không tìm thấy câu hỏi nào. Mỗi câu cần có trường "question".');
      return false;
    }
    setDraft((prev) => ({
      title: prev.title || parsed.title || fallbackTitle,
      drafts: [...prev.drafts, ...parsed.drafts],
    }));
    onNotify(`Đã tách ${parsed.drafts.length} câu. Xem lại rồi bấm Lưu.`);
    return true;
  };

  const callExtractApi = async (path: string, body: object): Promise<ParsedExam> => {
    const controller = new AbortController();
    abortRef.current = controller;
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, subjectHint: subject === 'Tất cả' ? '' : subject }),
      signal: controller.signal,
    });
    // Lỗi từ proxy hoặc parser có thể là HTML, không phải JSON
    const data = (await res.json().catch(() => ({}))) as { items?: unknown[]; error?: string };
    if (!res.ok || !Array.isArray(data.items)) {
      throw new Error(data.error || `Máy chủ báo lỗi ${res.status}. Hãy thử lại.`);
    }
    return normalizeExamItems(data, fallbackSubject);
  };

  const reportError = (err: unknown) => {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    setError(err instanceof Error ? err.message : 'Có lỗi khi đọc đề. Hãy thử lại.');
  };

  const importFiles = async (files: File[]) => {
    setError('');
    const tooBig = files.filter((f) => f.size > MAX_EXAM_FILE_BYTES);
    if (tooBig.length > 0) {
      setError(
        `${tooBig
          .map((f) => `"${f.name}" (${(f.size / 1048576).toFixed(1)} MB)`)
          .join(', ')} vượt quá 15 MB. Hãy tách nhỏ file, hoặc copy prompt ở tab JSON để dùng Gemini rồi dán kết quả vào.`
      );
      return;
    }
    try {
      for (const [i, file] of files.entries()) {
        setBusy(`Đang đọc ${file.name}${files.length > 1 ? ` (${i + 1}/${files.length})` : ''}...`);
        const mimeType =
          file.type || MIME_BY_EXT[file.name.split('.').pop()?.toLowerCase() ?? ''] || '';
        const parsed = await callExtractApi('/api/parse-exam-media', {
          mimeType,
          dataBase64: await readAsDataUrl(file),
        });
        addParsed(parsed, file.name.replace(/\.[^.]+$/, '').slice(0, 80));
      }
    } catch (err: unknown) {
      reportError(err);
    } finally {
      setBusy('');
    }
  };

  const importJson = (text: string, fallbackTitle: string) => {
    setError('');
    try {
      if (addParsed(parseExamJson(text, fallbackSubject), fallbackTitle)) setJsonText('');
    } catch (err: unknown) {
      setError(
        `JSON chưa đúng cú pháp: ${err instanceof Error ? err.message : 'không đọc được'}. Kiểm tra dấu phẩy, ngoặc, hoặc nhờ AI xuất lại.`
      );
    }
  };

  const importText = async () => {
    setError('');
    setBusy('Đang tách câu hỏi...');
    try {
      if (addParsed(await callExtractApi('/api/parse-exam-text', { text: rawText }), 'Đề dán nhanh')) {
        setRawText('');
      }
    } catch (err: unknown) {
      reportError(err);
    } finally {
      setBusy('');
    }
  };

  const copyPrompt = async () => {
    await copyTextSafe(
      buildExamJsonExtractPrompt(undefined, subject === 'Tất cả' ? undefined : subject)
    );
    onNotify('Đã copy prompt. Dán vào Gemini hoặc ChatGPT kèm file PDF.');
  };

  const valid = drafts.filter((d) => getDraftIssues(d).length === 0);
  const invalidCount = drafts.length - valid.length;
  const counts = summarizeQuestionFormats(drafts.map((d) => d.question));
  const overflow = valid.length > freeSlots;

  const save = () => {
    const base = title.trim() || 'Đề chưa đặt tên';
    // Trùng tên thì đánh số, tránh trộn hai đề khác nhau thành một
    let name = base;
    for (let n = 2; examSets.some((s) => s.title === name); n++) name = `${base} (${n})`;
    onSave(valid.map((d) => ({ ...d.question, examTitle: name })));
    const rest = drafts.filter((d) => !valid.includes(d));
    setDraft({ title: rest.length > 0 ? base : '', drafts: rest });
    onNotify(
      `Đã lưu ${valid.length} câu vào "${name}".${rest.length > 0 ? ` Còn ${rest.length} câu cần sửa.` : ''}`
    );
  };

  const textarea =
    'block w-full px-3 py-2 rounded-md border border-line bg-surface text-sm resize-y';

  return (
    <div className="space-y-5">
      <section className="nb-card p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-bold">Thêm đề thi</h2>
          <label className="flex items-center gap-2 text-sm">
            <span className="font-semibold">Môn của đề</span>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value as SubjectFilter)}
              className="px-3 rounded-md border border-line bg-surface text-sm"
            >
              {SUBJECT_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {s === 'Tất cả' ? 'Tự nhận diện' : s}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div role="tablist" aria-label="Cách nhập đề" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {FLOWS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={flow === f.id}
              onClick={() => {
                setFlow(f.id);
                setError('');
              }}
              className={`nb-btn !justify-start gap-3 px-4 py-2 text-left ${
                flow === f.id ? 'nb-btn-yellow' : 'nb-btn-soft'
              }`}
            >
              <span aria-hidden="true" className="[&>svg]:w-5 [&>svg]:h-5">
                {f.icon}
              </span>
              <span>
                <span className="block text-sm">{f.title}</span>
                <span className="block text-xs font-normal text-ink-muted">{f.note}</span>
              </span>
            </button>
          ))}
        </div>

        {flow === 'media' && (
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!busy && e.dataTransfer.files.length > 0) {
                void importFiles(Array.from(e.dataTransfer.files));
              }
            }}
            className={`flex flex-col items-center justify-center gap-2 min-h-[160px] p-6 rounded-lg border-2 border-dashed border-line-strong bg-canvas text-center focus-within:outline-2 focus-within:outline-primary-ink ${
              busy ? 'opacity-60' : 'cursor-pointer'
            }`}
          >
            <FileUp className="w-7 h-7 text-primary-ink" aria-hidden="true" />
            <span className="text-base font-semibold">Chọn PDF hoặc ảnh chụp đề</span>
            <span className="text-sm text-ink-muted">
              PDF, PNG, JPG, WEBP, mỗi file tối đa 15 MB. Chọn được nhiều ảnh cùng lúc.
            </span>
            <input
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg,image/webp"
              disabled={Boolean(busy)}
              className="sr-only"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (files.length > 0) void importFiles(files);
              }}
            />
          </label>
        )}

        {flow === 'json' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyPrompt()}
                className="nb-btn nb-btn-soft px-4 text-sm"
              >
                <Copy className="w-4 h-4" />
                Copy Prompt chuyển PDF sang JSON chuẩn B00
              </button>
              <a
                href={GEMINI_PRO_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="nb-link-sketch text-sm min-h-[44px]"
              >
                Mở Gemini
              </a>
            </div>
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">Dán JSON</span>
              <textarea
                rows={7}
                spellCheck={false}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                placeholder='{ "title": "Đề số 1", "items": [ { "question": "...", "options": [...], "answer": "A" } ] }'
                className={`${textarea} font-mono`}
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!jsonText.trim()}
                onClick={() => importJson(jsonText, 'Đề nhập JSON')}
                className="nb-btn nb-btn-primary px-5 text-sm disabled:opacity-50"
              >
                Đọc JSON
              </button>
              <label className="nb-btn nb-btn-soft px-4 text-sm min-h-[44px] focus-within:outline-2 focus-within:outline-primary-ink">
                <FileJson className="w-4 h-4" aria-hidden="true" />
                Chọn file .json
                <input
                  type="file"
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      void file
                        .text()
                        .then((t) => importJson(t, file.name.replace(/\.json$/i, '')))
                        .catch(reportError);
                    }
                  }}
                />
              </label>
            </div>
          </div>
        )}

        {flow === 'text' && (
          <div className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">Dán nội dung đề</span>
              <textarea
                rows={9}
                maxLength={60000}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={'Câu 1. Cho hàm số y = x^3 - 3x...\nA. ...  B. ...  C. ...  D. ...'}
                className={textarea}
              />
              <span className="block text-xs text-ink-muted">
                Dán được nhiều câu, kèm đáp án nếu có. Tối đa 60.000 ký tự mỗi lần.
              </span>
            </label>
            <button
              type="button"
              disabled={rawText.trim().length < 20 || Boolean(busy)}
              onClick={() => void importText()}
              className="nb-btn nb-btn-primary px-5 text-sm disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              AI tách câu hỏi
            </button>
          </div>
        )}

        {busy && (
          <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-primary-ink" aria-hidden="true" />
            <span>{busy} Đề dài có thể mất vài phút.</span>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="nb-btn nb-btn-soft px-3 text-sm"
            >
              Hủy
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="nb-trap-box p-3 text-sm flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-1" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{error}</span>
          </p>
        )}
      </section>

      {drafts.length > 0 && (
        <section aria-label="Xem trước đề" className="space-y-3">
          <div className="nb-card p-4 sm:p-6 space-y-4">
            <h2 className="text-lg font-bold">Xem trước: {counts.total} câu</h2>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(['mcq4', 'tf4', 'match', 'short'] as const).map((f) => (
                <div key={f}>
                  <dt className="text-xs text-ink-muted">{FORMAT_LABELS[f]}</dt>
                  <dd className="font-mono text-xl font-bold tabular-nums">{counts[f]}</dd>
                </div>
              ))}
            </dl>
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">Tên đề</span>
              <input
                value={title}
                maxLength={80}
                onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                className="block w-full px-3 rounded-md border border-line bg-surface text-sm"
              />
            </label>
            {invalidCount > 0 && (
              <p className="text-sm text-danger-ink">
                {invalidCount} câu còn thiếu dữ liệu. Sửa ở danh sách bên dưới; các câu này chưa được lưu.
              </p>
            )}
            {overflow && (
              <p className="text-sm text-danger-ink">
                Ngân hàng chỉ còn chỗ cho {freeSlots} câu. Hãy xóa bớt đề cũ hoặc bỏ bớt câu.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={valid.length === 0 || overflow}
                onClick={save}
                className="nb-btn nb-btn-primary px-5 text-sm disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                Lưu {valid.length} câu vào ngân hàng
              </button>
              <button
                type="button"
                onClick={() => setDraft({ title: '', drafts: [] })}
                className="nb-btn nb-btn-soft px-4 text-sm"
              >
                Bỏ bản xem trước
              </button>
            </div>
          </div>
          <ol className="space-y-2">
            {drafts.map((d, i) => (
              <DraftEditor
                key={d.question.id}
                index={i}
                draft={d}
                onChange={(next) =>
                  setDraft((prev) => ({
                    ...prev,
                    drafts: prev.drafts.map((x) => (x.question.id === d.question.id ? next : x)),
                  }))
                }
                onRemove={() =>
                  setDraft((prev) => ({
                    ...prev,
                    drafts: prev.drafts.filter((x) => x.question.id !== d.question.id),
                  }))
                }
              />
            ))}
          </ol>
        </section>
      )}

      <section className="nb-card p-4 sm:p-6 space-y-3">
        <h2 className="text-base font-bold">Đề đã lưu</h2>
        {examSets.length === 0 ? (
          <p className="text-sm text-ink-muted">Chưa có đề nào. Nhập đề đầu tiên ở phía trên.</p>
        ) : (
          <ul className="divide-y divide-line">
            {examSets.map((s) => (
              <li key={s.title} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{s.title}</span>
                  <span className="block text-xs text-ink-muted">{s.count} câu</span>
                </span>
                {confirmDelete === s.title ? (
                  <span className="flex flex-wrap items-center gap-2 text-sm">
                    Xóa đề này và lịch ôn của các câu trong đề?
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteExam(s.title);
                        setConfirmDelete('');
                      }}
                      className="nb-btn !bg-danger !border-danger !text-white px-3 text-sm"
                    >
                      Xóa đề
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete('')}
                      className="nb-btn nb-btn-soft px-3 text-sm"
                    >
                      Giữ lại
                    </button>
                  </span>
                ) : (
                  <span className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenExam(s.title, 'exam')}
                      className="nb-btn nb-btn-primary px-3 text-sm"
                    >
                      <Play className="w-4 h-4" />
                      Thi thử
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenExam(s.title, 'practice')}
                      className="nb-btn nb-btn-soft px-3 text-sm"
                    >
                      Luyện tập
                    </button>
                    <button
                      type="button"
                      aria-label={`Xóa đề ${s.title}`}
                      onClick={() => setConfirmDelete(s.title)}
                      className="nb-btn nb-btn-soft px-3"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
