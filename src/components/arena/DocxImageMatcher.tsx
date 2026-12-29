import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { ArenaQuestion } from '../../types/b00';
import {
  applyImages,
  listTargets,
  proposeTargets,
  readDocxImages,
  type DocxImage,
  type DocxImages,
  type ImageTarget,
  type TargetOption,
} from '../../utils/docxImageExtractor';
import { createExamImageId, deleteExamImages, putExamImage } from '../../utils/examImages';
import { collectImageIds } from '../../utils/examImportFiles';
import { MathText } from '../MathText';

interface DocxImageMatcherProps {
  /** Các câu của đề, đúng thứ tự hiển thị. Rỗng thì khóa nút. */
  questions: ArenaQuestion[];
  /** Ghi chú thêm trong hộp xem trước. */
  note?: string;
  /** Nhận hàm gắn ảnh cho từng câu; ảnh đã nằm trong IndexedDB. */
  onApply: (apply: (q: ArenaQuestion) => ArenaQuestion) => void;
}

/** Nút chọn file .docx gốc và hộp xem trước kết quả ghép ảnh vào từng câu. */
export const DocxImageMatcher: React.FC<DocxImageMatcherProps> = ({ questions, note, onApply }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [found, setFound] = useState<DocxImages | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  const read = async (file: File) => {
    setError('');
    setLoading(true);
    try {
      if (!/\.docx$/i.test(file.name)) {
        throw new Error('Hãy chọn file .docx. File .doc cũ cần mở bằng Word rồi lưu lại dạng .docx.');
      }
      const result = await readDocxImages(file, questions);
      if (!mounted.current) return;
      if (result.images.length > 0) setFound(result);
      else {
        setError(
          result.unsupported > 0
            ? `"${file.name}" chỉ có ${result.unsupported} hình WMF/EMF, trình duyệt không hiển thị được. Hãy chụp lại rồi gắn tay.`
            : `Không tìm thấy hình nào dùng được trong "${file.name}".`
        );
      }
    } catch (err: unknown) {
      if (mounted.current) setError(err instanceof Error ? err.message : 'Không đọc được file Word.');
    } finally {
      if (mounted.current) setLoading(false);
    }
  };

  const disabled = loading || questions.length === 0;
  return (
    <>
      <label
        className={`nb-btn nb-btn-soft px-4 text-sm min-h-[44px] focus-within:outline-2 focus-within:outline-primary-ink ${
          disabled ? 'opacity-50' : ''
        }`}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        ) : (
          <span aria-hidden="true">📎</span>
        )}
        {loading ? 'Đang tách ảnh...' : 'Tách ảnh từ .docx (Offline)'}
        <input
          type="file"
          accept=".docx"
          disabled={disabled}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void read(file);
          }}
        />
      </label>
      {error && (
        <p role="alert" className="basis-full text-sm text-danger-ink [overflow-wrap:anywhere]">
          {error}
        </p>
      )}
      {found && (
        <MatchDialog
          found={found}
          questions={questions}
          note={note}
          onClose={() => setFound(null)}
          onApply={onApply}
        />
      )}
    </>
  );
};

const MatchDialog: React.FC<{
  found: DocxImages;
  questions: ArenaQuestion[];
  note?: string;
  onClose: () => void;
  onApply: DocxImageMatcherProps['onApply'];
}> = ({ found, questions, note, onClose, onApply }) => {
  const { images, icons, unsupported, unsupportedNos } = found;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [replace, setReplace] = useState(false);
  /** Lựa chọn của người dùng, theo vị trí ảnh. */
  const [picks, setPicks] = useState<Record<number, ImageTarget[]>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => dialogRef.current?.showModal(), []);

  const proposals = useMemo(
    () => proposeTargets(images, questions, replace),
    [images, questions, replace]
  );
  const options = useMemo(() => listTargets(questions), [questions]);
  const existing = useMemo(() => collectImageIds(questions).size, [questions]);
  const targets = proposals.map((p, i) => picks[i] ?? p.targets);
  const count = targets.filter((t) => t.length > 0).length;

  const confirm = async () => {
    setSaving(true);
    setError('');
    const saved: string[] = [];
    const assigned = new Map<ImageTarget, string[]>();
    try {
      for (const [i, chosen] of targets.entries()) {
        if (chosen.length === 0) continue;
        const id = createExamImageId();
        await putExamImage(id, images[i].blob);
        saved.push(id);
        chosen.forEach((t) => assigned.set(t, [...(assigned.get(t) ?? []), id]));
      }
    } catch {
      void deleteExamImages(saved).catch(() => undefined);
      setError('Không lưu được ảnh, bộ nhớ trình duyệt có thể đã đầy. Đề chưa bị thay đổi.');
      setSaving(false);
      return;
    }
    onApply((q) => applyImages(q, assigned, replace));
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="docx-match-title"
      onCancel={(e) => saving && e.preventDefault()}
      onClose={onClose}
      className="m-auto w-[min(94vw,680px)] max-h-[90dvh] overflow-hidden rounded-lg border border-line bg-surface text-ink p-0 backdrop:bg-scrim"
    >
      <div className="flex flex-col max-h-[calc(90dvh-2px)]">
        <header className="p-4 sm:px-5 border-b border-line space-y-1">
          <h2 id="docx-match-title" className="text-lg font-bold">
            Đã tách {images.length} ảnh từ file Word
          </h2>
          <p className="text-sm text-ink-muted">
            Kiểm tra từng ảnh, sửa số câu nếu bị lệch rồi xác nhận. Một ảnh có thể gắn cho nhiều câu.
            {icons > 0 && ` Đã bỏ qua ${icons} icon nhỏ.`}
            {note && ` ${note}`}
          </p>
        </header>

        <div className="relative flex-1 min-h-0 overflow-y-auto px-4 sm:px-5">
          {unsupported > 0 && (
            <p className="mt-3 rounded-lg border border-warn bg-warn-soft p-3 text-sm flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {unsupported} hình hoặc công thức WMF/EMF không hiển thị được trên web
                {unsupportedNos.length > 0 && ` (câu ${unsupportedNos.join(', ')} trong file Word)`}.
                Hãy chụp lại rồi gắn tay.
              </span>
            </p>
          )}
          {existing > 0 && (
            <label className="mt-3 flex items-center gap-3 min-h-[44px] text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={replace}
                disabled={saving}
                onChange={(e) => {
                  setReplace(e.target.checked);
                  setPicks({});
                }}
                className="w-5 h-5 shrink-0 accent-(--primary)"
              />
              Gỡ {existing} ảnh đang có trong đề và ghép lại từ đầu
            </label>
          )}
          <ol className="divide-y divide-line">
            {images.map((img, i) => (
              <li key={i} className="py-3 flex items-start gap-3">
                <Thumbnail image={img} no={i + 1} />
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="text-sm font-semibold">Ảnh {i + 1}</p>
                  {img.above && (
                    <div className="text-sm border-l-2 border-line-strong pl-2">
                      <span className="block text-xs text-ink-muted">Chữ ngay phía trên ảnh</span>
                      <div className="line-clamp-2 [overflow-wrap:anywhere]">
                        <MathText text={img.above} />
                      </div>
                    </div>
                  )}
                  <TargetPicker
                    // Đổi chế độ gỡ ảnh cũ thì gợi ý thay đổi, nên dựng lại ô nhập
                    key={String(replace)}
                    imageNo={i + 1}
                    targets={targets[i]}
                    questions={options.questions}
                    passages={options.passages}
                    disabled={saving}
                    onChange={(next) => setPicks((prev) => ({ ...prev, [i]: next }))}
                  />
                  <p className="text-xs text-ink-muted">
                    {picks[i] === undefined ? proposals[i].reason : 'Bạn đã chọn lại.'}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <footer className="p-4 sm:px-5 border-t border-line space-y-3">
          {error && (
            <p role="alert" className="text-sm text-danger-ink">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto text-sm text-ink-muted tabular-nums">
              Gắn {count}/{images.length} ảnh
            </span>
            <button
              type="button"
              disabled={saving}
              onClick={() => dialogRef.current?.close()}
              className="nb-btn nb-btn-soft min-h-[44px] px-4 text-sm"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving || count === 0}
              onClick={() => void confirm()}
              className="nb-btn nb-btn-primary min-h-[44px] px-4 text-sm disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <span aria-hidden="true">💾</span>
              )}
              Lưu ảnh &amp; Đồng bộ
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
};

/** "10-12, 15" -> [10, 11, 12, 15]; `invalid` là phần không đọc được hoặc đề không có. */
function parseNumbers(text: string, total: number): { nos: number[]; invalid: string[] } {
  const nos = new Set<number>();
  const invalid: string[] = [];
  const tokens = text.replace(/\s*[-–—]\s*/g, '-').split(/[\s,;]+/).filter(Boolean);
  for (const token of tokens) {
    const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(token);
    const from = Number(m?.[1]);
    const to = Number(m?.[2] ?? m?.[1]);
    if (!m || from < 1 || to > total || to < from) invalid.push(token);
    else for (let n = from; n <= to; n++) nos.add(n);
  }
  return { nos: [...nos].sort((a, b) => a - b), invalid };
}

/** Ô nhập số câu (một hoặc nhiều) và chọn ngữ liệu chung cho một ảnh. */
const TargetPicker: React.FC<{
  imageNo: number;
  targets: ImageTarget[];
  questions: TargetOption[];
  passages: TargetOption[];
  disabled: boolean;
  onChange: (next: ImageTarget[]) => void;
}> = ({ imageNo, targets, questions, passages, disabled, onChange }) => {
  const errorId = useId();
  const [text, setText] = useState(() =>
    questions.flatMap((o, i) => (targets.includes(o.target) ? [i + 1] : [])).join(', ')
  );
  const { nos, invalid } = parseNumbers(text, questions.length);
  const passage = passages.find((o) => targets.includes(o.target));
  const picked = [...(passage ? [passage] : []), ...nos.map((no) => questions[no - 1])];
  const commit = (nextText: string, nextPassage: ImageTarget | undefined) =>
    onChange([
      ...(nextPassage ? [nextPassage] : []),
      ...parseNumbers(nextText, questions.length).nos.map((no) => questions[no - 1].target),
    ]);
  const field = 'min-h-[44px] px-3 rounded-md border border-line-strong bg-surface text-sm';
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex-1 min-w-[11rem] flex items-center gap-2 text-sm">
          <span className="shrink-0">Gắn vào câu</span>
          <input
            type="text"
            value={text}
            disabled={disabled}
            placeholder="VD: 10-12, 15"
            aria-label={`Ảnh ${imageNo}: gắn vào các câu số`}
            aria-invalid={invalid.length > 0}
            aria-describedby={invalid.length > 0 ? errorId : undefined}
            onChange={(e) => {
              setText(e.target.value);
              commit(e.target.value, passage?.target);
            }}
            className={`${field} flex-1 min-w-0 w-full font-mono`}
          />
        </label>
        {passages.length > 0 && (
          <select
            aria-label={`Ảnh ${imageNo}: ngữ liệu chung`}
            value={passage?.target ?? ''}
            disabled={disabled}
            onChange={(e) => commit(text, e.target.value || undefined)}
            className={`${field} flex-1 min-w-[11rem]`}
          >
            <option value="">Không gắn vào ngữ liệu chung</option>
            {passages.map((o) => (
              <option key={o.target} value={o.target}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </div>
      {invalid.length > 0 && (
        <p id={errorId} role="alert" className="text-xs text-danger-ink">
          Bỏ qua &quot;{invalid.join(', ')}&quot;: chỉ nhận số câu từ 1 đến {questions.length}.
        </p>
      )}
      {picked.length === 0 ? (
        <p className="text-sm font-semibold text-ink-muted">Chưa gắn vào câu nào, ảnh sẽ bị bỏ qua.</p>
      ) : (
        <ul className="text-sm space-y-0.5">
          {picked.map((o) => (
            <li key={o.target} className="line-clamp-1 [overflow-wrap:anywhere]">
              <span className="font-semibold">{o.label}:</span> <MathText text={o.text} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const Thumbnail: React.FC<{ image: DocxImage; no: number }> = ({ image, no }) => {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(image.blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [image]);
  // Nền trắng cố định: hình trong đề thường là nét đen trên nền trong suốt
  return (
    <span className="w-28 h-24 shrink-0 flex items-center justify-center rounded-md border border-line bg-white p-1">
      {url && <img src={url} alt={`Ảnh ${no}`} className="max-w-full max-h-full object-contain" />}
    </span>
  );
};
