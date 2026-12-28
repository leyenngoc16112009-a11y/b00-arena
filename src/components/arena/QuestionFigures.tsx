import React, { useEffect, useRef, useState } from 'react';
import { ImageOff, Maximize2, X } from 'lucide-react';
import { loadExamImage, onExamImageStored } from '../../utils/examImages';

/** URL tạm của một ảnh trong IndexedDB; null khi đang tải, '' khi máy này không có ảnh. */
function useExamImageUrl(id: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let objectUrl = '';
    let cancelled = false;
    setUrl(null);
    const load = () =>
      loadExamImage(id)
        .catch(() => null)
        .then((blob) => {
          if (cancelled || objectUrl) return;
          if (blob) objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        });
    void load();
    const unsubscribe = onExamImageStored((stored) => {
      if (stored === id) void load();
    });
    return () => {
      cancelled = true;
      unsubscribe();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  return url;
}

/** Ảnh minh họa của câu hỏi hoặc ngữ liệu; chạm để phóng to. */
export const QuestionFigures: React.FC<{ ids?: string[]; label: string }> = ({ ids, label }) =>
  ids && ids.length > 0 ? (
    <div className="flex flex-wrap gap-3">
      {ids.map((id, i) => (
        <Figure key={id} id={id} alt={ids.length > 1 ? `${label}, hình ${i + 1}` : label} />
      ))}
    </div>
  ) : null;

const Figure: React.FC<{ id: string; alt: string }> = ({ id, alt }) => {
  const url = useExamImageUrl(id);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  if (url === null) {
    return <div aria-hidden="true" className="w-full max-w-md h-40 rounded-lg bg-sunken" />;
  }
  if (url === '') {
    return (
      <p className="flex items-center gap-2 px-3 py-2 rounded-lg border border-line text-sm text-ink-muted">
        <ImageOff className="w-4 h-4 shrink-0" aria-hidden="true" />
        Ảnh chưa có trên máy này. Bấm Force Sync để tải từ Cloud.
      </p>
    );
  }
  return (
    <>
      {/* Nền trắng cố định: hình trong đề thường là nét đen trên nền trong suốt */}
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        aria-label={`Phóng to: ${alt}`}
        className="relative max-w-full rounded-lg border border-line bg-white p-2 cursor-zoom-in"
      >
        <img src={url} alt={alt} className="block max-w-full max-h-72 object-contain" />
        <span
          aria-hidden="true"
          className="absolute bottom-1 right-1 p-1.5 rounded-md bg-inverse text-on-inverse"
        >
          <Maximize2 className="w-4 h-4" />
        </span>
      </button>
      <dialog
        ref={dialogRef}
        aria-label={alt}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto max-w-[96vw] max-h-[94dvh] rounded-lg border border-line bg-white p-3 backdrop:bg-scrim"
      >
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Đóng ảnh"
          className="sticky top-0 left-full rounded-md bg-inverse text-on-inverse cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        <img src={url} alt={alt} className="block w-[min(90vw,1100px)] max-h-[80dvh] object-contain" />
      </dialog>
    </>
  );
};
