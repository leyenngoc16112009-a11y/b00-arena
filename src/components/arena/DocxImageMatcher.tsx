import React, { useEffect, useMemo, useRef, useState } from 'react';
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
} from '../../utils/docxImages';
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
            : `Không tìm thấy ảnh nào trong "${file.name}".`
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
        {loading ? 'Đang tách ảnh...' : 'Ghép ảnh tự động từ file .docx'}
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
  const { images, unsupported, unsupportedNos } = found;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [replace, setReplace] = useState(false);
  /** Lựa chọn của người dùng, theo vị trí ảnh. */
  const [picks, setPicks] = useState<Record<number, ImageTarget>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => dialogRef.current?.showModal(), []);

  const proposals = useMemo(
    () => proposeTargets(images, questions, replace),
    [images, questions, replace]
  );
  const options = useMemo(() => listTargets(questions), [questions]);
  const byTarget = useMemo(
    () => new Map([...options.questions, ...options.passages].map((o) => [o.target, o])),
    [options]
  );
  const existing = useMemo(() => collectImageIds(questions).size, [questions]);
  const targets = proposals.map((p, i) => picks[i] ?? p.target);
  const count = targets.filter(Boolean).length;

  const confirm = async () => {
    setSaving(true);
    setError('');
    const saved: string[] = [];
    const assigned = new Map<ImageTarget, string[]>();
    try {
      for (const [i, target] of targets.entries()) {
        if (!target) continue;
        const id = createExamImageId();
        await putExamImage(id, images[i].blob);
        saved.push(id);
        assigned.set(target, [...(assigned.get(target) ?? []), id]);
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
            Kiểm tra từng ảnh, đổi lại câu nếu bị lệch rồi xác nhận.{note && ` ${note}`}
          </p>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5">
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
            {images.map((img, i) => {
              const picked = byTarget.get(targets[i]);
              return (
                <li key={i} className="py-3 flex items-start gap-3">
                  <Thumbnail image={img} no={i + 1} />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <label className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold">
                        Ảnh {i + 1} <span aria-hidden="true">→</span>
                      </span>
                      <select
                        value={targets[i]}
                        disabled={saving}
                        onChange={(e) => setPicks((prev) => ({ ...prev, [i]: e.target.value }))}
                        className="flex-1 min-w-[10rem] min-h-[44px] px-3 rounded-md border border-line bg-surface text-sm"
                      >
                        <option value="">Bỏ qua ảnh này</option>
                        <optgroup label="Câu hỏi">
                          {options.questions.map((o) => (
                            <option key={o.target} value={o.target}>
                              {o.label}
                            </option>
                          ))}
                        </optgroup>
                        {options.passages.length > 0 && (
                          <optgroup label="Ngữ liệu chung">
                            {options.passages.map((o) => (
                              <option key={o.target} value={o.target}>
                                {o.label}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </label>
                    {picked && (
                      <div className="text-sm line-clamp-2">
                        <MathText text={picked.text} />
                      </div>
                    )}
                    <p className="text-xs text-ink-muted">
                      {picks[i] === undefined ? proposals[i].reason : 'Bạn đã chọn lại.'}
                    </p>
                  </div>
                </li>
              );
            })}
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
                <span aria-hidden="true">✅</span>
              )}
              Xác nhận gắn ảnh &amp; Đồng bộ
            </button>
          </div>
        </footer>
      </div>
    </dialog>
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
