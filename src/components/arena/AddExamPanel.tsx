import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import type { ArenaQuestion, B00Subject, ExamSetMeta, MemoryHack } from '../../types/b00';
import { findQuestionTopic, resolveHubChapter } from '../../data/cheatSheet';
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
import { extractExamWithAi, solveDraftsWithAi } from '../../utils/examAi';
import {
  applyAiSolution,
  buildExamJsonExtractPrompt,
  buildVsatJsonPrompt,
  getDraftIssues,
  hasCompleteBody,
  isImagePending,
  needsAiSolution,
  UNSORTED_TOPIC,
  normalizeExamItems,
  type ExamDraft,
  type ParsedExam,
} from '../../utils/examImport';
import { readDocx, readMarkdown, type ExamDocument } from '../../utils/examDocument';
import {
  buildPackPrompt,
  extractKnowledge,
  findDuplicateKnowledge,
  parseExamPack,
  toHubCards,
  type KnowledgeItem,
} from '../../utils/examPack';
import { deleteExamImages } from '../../utils/examImages';
import {
  attachDraftImages,
  collectImageIds,
  guessExamSubject,
  matchDocumentFigures,
} from '../../utils/examImportFiles';
import type { GeminiPart } from '../../utils/geminiClient';
import { copyTextSafe } from '../../utils/textHelpers';
import { getDefaultVsatMinutes } from '../../utils/vsatScoring';
import { examLinesToText, parseExamLines, readQuestionFigures } from '../../utils/vsatTextParser';
import { SubjectBadge } from '../SubjectBadge';
import { DraftEditor } from './DraftEditor';
import { KnowledgePackPanel, type HubTarget } from './KnowledgePackPanel';

type ImportFlow = 'file' | 'json' | 'text';

const FLOWS: { id: ImportFlow; title: string; note: string; icon: React.ReactElement }[] = [
  { id: 'file', title: 'Tải file đề', note: 'Word, PDF, Markdown, JSON, ảnh', icon: <FileUp /> },
  { id: 'json', title: 'Nhập JSON Offline', note: 'Từ Claude, Gemini, ChatGPT', icon: <FileJson /> },
  { id: 'text', title: 'Dán văn bản', note: 'Tách câu ngay trên máy', icon: <ClipboardPaste /> },
];

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const FILE_ACCEPT = '.docx,.pdf,.md,.markdown,.txt,.json,.png,.jpg,.jpeg,.webp';
const MAX_MINUTES = 240;

interface DraftState {
  title: string;
  drafts: ExamDraft[];
  /** Phút làm bài người dùng nhập; rỗng thì theo mặc định của môn. */
  minutes: string;
  /** Đề đã lưu một phần: các câu sửa xong sau đó vào tiếp đề này. */
  appendTo?: string;
  /** Mục trong mảng knowledge_pack của JSON vừa nạp. */
  packItems: KnowledgeItem[];
  /** Mục người dùng đã tự tick hoặc bỏ tick; còn lại theo mặc định. */
  picks: Record<string, boolean>;
  /** Mục đã đổi chương so với chương tự nhận diện. */
  targets: Record<string, HubTarget>;
}

const EMPTY_DRAFT: DraftState = {
  title: '',
  drafts: [],
  minutes: '',
  packItems: [],
  picks: {},
  targets: {},
};

/** Tài liệu vừa đọc bằng bộ tách trên máy, giữ lại để nhờ AI chuẩn hóa nếu tách chưa đủ. */
interface SourceDocument {
  name: string;
  text: string;
  images: string[];
  savedImages: Map<string, string>;
  draftIds: string[];
  note: string;
  /** AI đã tách lại cả đề, không tách lần nữa. */
  reread?: boolean;
}

/** Bản nháp chưa lưu được giữ khi chuyển tab, để không phải gọi AI lại. */
const DRAFT_KEY = 'b00_exam_drafts_v1';

function loadDraft(): DraftState {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? 'null');
    if (saved && Array.isArray(saved.drafts)) return { ...EMPTY_DRAFT, ...saved };
  } catch {
    // Bản nháp hỏng thì bắt đầu lại
  }
  return EMPTY_DRAFT;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Không đọc được tệp "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

/** Sửa ngữ liệu ở một câu thì các câu cùng cụm đổi theo. */
function syncPassage(other: ExamDraft, before: ExamDraft, after: ExamDraft): ExamDraft {
  const { passageGroup, passage } = after.question;
  if (!passageGroup || other.question.passageGroup !== passageGroup) return other;
  if (before.question.passage === passage) return other;
  return { ...other, question: { ...other.question, passage } };
}

export interface ExamSet extends ExamSetMeta {
  count: number;
}

interface AddExamPanelProps {
  examSets: ExamSet[];
  /** Ngân hàng câu, để không xóa nhầm ảnh mà câu đã lưu đang dùng. */
  questions: ArenaQuestion[];
  /** Số câu còn thêm được trước khi ngân hàng đầy. */
  freeSlots: number;
  onSave: (items: ArenaQuestion[], meta: ExamSetMeta) => void;
  onDeleteExam: (title: string) => void;
  /** Dòng trạng thái đồng bộ đề lên Cloud. */
  syncStatus: React.ReactNode;
  /** Thẻ đang có trong Cheat Sheet Hub, để không nạp trùng. */
  hacks: MemoryHack[];
  onSaveKnowledge: (hacks: MemoryHack[]) => void;
  onOpenExam: (title: string, mode: 'practice' | 'exam') => void;
  onNotify: (msg: string) => void;
}

export const AddExamPanel: React.FC<AddExamPanelProps> = ({
  examSets,
  questions,
  freeSlots,
  onSave,
  onDeleteExam,
  syncStatus,
  hacks,
  onSaveKnowledge,
  onOpenExam,
  onNotify,
}) => {
  const [flow, setFlow] = useState<ImportFlow>('file');
  const [subject, setSubject] = useState<SubjectFilter>('Tất cả');
  const [draftState, setDraft] = useState(loadDraft);
  const { title, drafts, minutes, appendTo, packItems, picks, targets } = draftState;
  const [source, setSource] = useState<SourceDocument | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [rawText, setRawText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState('');
  const [matching, setMatching] = useState(false);
  const [matchNote, setMatchNote] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draftState));
    } catch {
      // Hết quota: bản nháp chỉ còn trong bộ nhớ
    }
  }, [draftState]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const pickSubject = (name: string, content: string): B00Subject =>
    subject === 'Tất cả' ? guessExamSubject(name, content) : subject;

  /** Lưu ảnh, gắn chương rồi đưa vào bản xem trước. `replaceIds`: các câu cũ bị thay thế. */
  const addParsed = async (
    parsed: ParsedExam,
    fallbackTitle: string,
    images: string[] = [],
    savedImages = new Map<string, string>(),
    replaceIds: string[] = []
  ): Promise<ExamDraft[]> => {
    if (parsed.drafts.length === 0) return [];
    const { drafts: withImages, failed } = await attachDraftImages(
      parsed.drafts,
      images,
      savedImages
    );
    const ready = withImages.map((d) => {
      if (d.question.topic !== UNSORTED_TOPIC) return d;
      const topic = findQuestionTopic(d.question)?.name;
      return topic ? { ...d, question: { ...d.question, topic } } : d;
    });
    setDraft((prev) => ({
      ...prev,
      title: prev.title || parsed.title || fallbackTitle,
      drafts: [...prev.drafts.filter((d) => !replaceIds.includes(d.question.id)), ...ready],
    }));
    onNotify(
      `Đã tách ${ready.length} câu. Xem lại rồi bấm Lưu.${failed > 0 ? ` ${failed} ảnh không tải được, hãy gắn lại bằng tay.` : ''}`
    );
    return ready;
  };

  const NO_QUESTION = 'Không tìm thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng "Câu 1", "Câu 2"...';

  /** Tách đề ngay trên máy; tách chưa đủ thì đề nghị AI chuẩn hóa lại, không tự gọi AI. */
  const importDocument = async (doc: ExamDocument, name: string): Promise<boolean> => {
    const text = examLinesToText(doc.lines);
    const parsed = parseExamLines(doc.lines);
    const savedImages = new Map<string, string>();
    const added = await addParsed(
      normalizeExamItems(parsed, pickSubject(`${name} ${parsed.title}`, text)),
      name,
      doc.images,
      savedImages
    );
    const incomplete = added.filter((d) => getDraftIssues(d).length > 0).length;
    const notes = [
      added.length === 0 && NO_QUESTION,
      incomplete > 0 && `${incomplete}/${added.length} câu còn thiếu đáp án hoặc nội dung.`,
      doc.unsupportedImages > 0 &&
        `${doc.unsupportedImages} hình hoặc công thức MathType (WMF/EMF) không hiển thị được trên web. Hãy chụp lại rồi gắn vào câu, hoặc xuất file ra PDF để AI đọc.`,
    ].filter(Boolean);
    setSource(
      notes.length > 0
        ? {
            name,
            text,
            images: doc.images,
            savedImages,
            draftIds: added.map((d) => d.question.id),
            note: notes.join(' '),
          }
        : null
    );
    return added.length > 0;
  };

  const startAi = (): AbortSignal => {
    const controller = new AbortController();
    abortRef.current = controller;
    return controller.signal;
  };

  const extractWithAi = async (part: GeminiPart, name: string, signal: AbortSignal) => {
    const { error: partial, ...exam } = await extractExamWithAi(
      part,
      subject === 'Tất cả' ? '' : subject,
      { signal, onProgress: setBusy }
    );
    return {
      parsed: normalizeExamItems(exam, pickSubject(name, JSON.stringify(exam.items))),
      partial,
    };
  };

  /**
   * Câu đủ nội dung thì AI chỉ giải và điền phần còn trống. Bộ tách trên máy làm sót nội dung
   * thì AI tách lại cả đề một lần trước khi giải.
   */
  const normalizeWithAi = async () => {
    if (!source) return;
    setError('');
    setBusy('AI đang chuẩn hóa lại đề...');
    const signal = startAi();
    let current = source;
    let targets = sourceDrafts;
    try {
      if (willReread) {
        const { parsed, partial } = await extractWithAi(
          { text: `NỘI DUNG ĐỀ:\n"""\n${source.text}\n"""` },
          source.name,
          signal
        );
        // Đọc dở dang thì giữ nguyên bản đã tách, tránh mất câu
        if (partial) throw partial;
        if (parsed.drafts.length === 0) throw new Error(NO_QUESTION);
        targets = await addParsed(
          parsed,
          source.name,
          source.images,
          source.savedImages,
          source.draftIds
        );
        current = { ...source, reread: true, draftIds: targets.map((d) => d.question.id) };
        setSource(current);
      }
      await solveDraftsWithAi(
        targets.filter((d) => hasCompleteBody(d) && needsAiSolution(d)),
        {
          signal,
          onProgress: setBusy,
          onBatch: (solutions) => {
            const fill = (d: ExamDraft) => {
              const solution = solutions.get(d.question.id);
              return solution ? applyAiSolution(d, solution) : d;
            };
            targets = targets.map(fill);
            setDraft((prev) => ({ ...prev, drafts: prev.drafts.map(fill) }));
          },
        }
      );
      onNotify('AI đã xử lý xong đề. Hãy kiểm tra các câu ghi "AI tự giải" trước khi lưu.');
    } catch (err: unknown) {
      reportError(err);
    } finally {
      const left = targets.filter((d) => getDraftIssues(d).length > 0).length;
      const unsolved = targets.length === 0 || targets.some(needsAiSolution);
      // Đề có thể đã được lưu hoặc bỏ trong lúc chờ, khi đó source là null
      setSource((prev) =>
        prev && (left > 0 || unsolved)
          ? {
              ...current,
              note:
                left > 0
                  ? `${left}/${targets.length} câu còn thiếu đáp án hoặc nội dung. Bấm lại để AI làm tiếp, hoặc tự sửa các câu có hình hay thiếu dữ kiện.`
                  : targets.length > 0
                    ? 'Đã đủ đáp án, một số câu chưa có đủ 4 tầng giải thích.'
                    : source.note,
            }
          : null
      );
      setBusy('');
    }
  };

  const reportError = (err: unknown) => {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    setError(err instanceof Error ? err.message : 'Có lỗi khi đọc đề. Hãy thử lại.');
  };

  const importFiles = async (files: File[]) => {
    setError('');
    setSource(null);
    const tooBig = files.filter((f) => f.size > MAX_EXAM_FILE_BYTES);
    if (tooBig.length > 0) {
      setError(
        `${tooBig
          .map((f) => `"${f.name}" (${(f.size / 1048576).toFixed(1)} MB)`)
          .join(', ')} vượt quá 15 MB. Hãy tách nhỏ file, hoặc copy prompt ở tab Nhập JSON Offline để dùng Gemini rồi dán kết quả vào.`
      );
      return;
    }
    try {
      const jsonFiles = files.filter((f) => /\.json$/i.test(f.name));
      if (jsonFiles.length > 0) await importJsonFiles(jsonFiles);
      for (const [i, file] of files.entries()) {
        if (jsonFiles.includes(file)) continue;
        setBusy(`Đang đọc ${file.name}${files.length > 1 ? ` (${i + 1}/${files.length})` : ''}...`);
        const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
        const name = file.name.replace(/\.[^.]+$/, '').slice(0, 80);
        if (ext === 'docx') {
          await importDocument(await readDocx(file), name);
        } else if (['md', 'markdown', 'txt'].includes(ext)) {
          await importDocument(readMarkdown(await file.text()), name);
        } else if (ext === 'doc') {
          setError(`"${file.name}" là Word đời cũ. Mở bằng Word rồi lưu lại dạng .docx.`);
        } else if (MIME_BY_EXT[ext]) {
          const dataUrl = await readAsDataUrl(file);
          const { parsed, partial } = await extractWithAi(
            { inlineData: { mimeType: MIME_BY_EXT[ext], data: dataUrl.slice(dataUrl.indexOf(',') + 1) } },
            name,
            startAi()
          );
          if ((await addParsed(parsed, name)).length === 0) setError(NO_QUESTION);
          else if (partial) setError(`${file.name}: ${partial.message}`);
        } else {
          setError(`Chưa hỗ trợ "${file.name}". Dùng .docx, .pdf, .md, .json hoặc ảnh PNG, JPG, WEBP.`);
        }
      }
    } catch (err: unknown) {
      reportError(err);
    } finally {
      setBusy('');
    }
  };

  const importJson = async (text: string, fallbackTitle: string) => {
    setError('');
    setMatchNote('');
    try {
      const pack = parseExamPack(text, pickSubject(fallbackTitle, text));
      if (pack.drafts.length === 0 && pack.knowledge.length === 0) {
        setError('Không tìm thấy câu hỏi nào. Mỗi câu cần có trường "question".');
        return;
      }
      await addParsed(pack, fallbackTitle);
      setDraft((prev) => ({
        ...prev,
        minutes: prev.minutes || (pack.minutes ? String(pack.minutes) : ''),
        packItems: [...prev.packItems, ...pack.knowledge],
        // Phần 2 chỉ có knowledge_pack: dùng nó thay cho kiến thức trích từ các câu của phần 1
        drafts:
          pack.drafts.length === 0
            ? prev.drafts.map((d) => (d.knowledge ? { ...d, knowledge: 'pack' } : d))
            : prev.drafts,
      }));
      if (pack.drafts.length === 0) {
        onNotify(`Đã đọc ${pack.knowledge.length} mục kiến thức. Chọn mục cần nạp vào Hub.`);
      }
      setJsonText('');
    } catch (err: unknown) {
      setError(
        `JSON chưa đúng cú pháp: ${err instanceof Error ? err.message : 'không đọc được'}. Kiểm tra dấu phẩy, ngoặc, hoặc nhờ AI xuất lại.`
      );
    }
  };

  /** Nhiều file được nối theo tên, để "phan-1.json" và "phan-2.json" thành một đề. */
  const importJsonFiles = async (files: File[]) => {
    const sorted = [...files].sort((x, y) =>
      x.name.localeCompare(y.name, 'vi', { numeric: true })
    );
    const texts = await Promise.all(sorted.map((f) => f.text()));
    await importJson(texts.join('\n'), sorted[0].name.replace(/\.json$/i, '').slice(0, 80));
  };

  /** Lấy ảnh trong file Word gốc gắn vào các câu JSON đánh dấu hasImage, theo số thứ tự câu. */
  const attachDocxImages = async (file: File) => {
    setMatching(true);
    setMatchNote('');
    try {
      const doc = await readDocx(file);
      const figures = readQuestionFigures(doc.lines);
      const matches = matchDocumentFigures(drafts, figures);
      const { drafts: withImages, failed } = await attachDraftImages(
        drafts.flatMap((d) => {
          const figure = matches.get(d.question.id);
          return figure && figure.images.length + figure.passageImages.length > 0
            ? [{ ...d, pendingImages: { question: figure.images, passage: figure.passageImages } }]
            : [];
        }),
        doc.images,
        new Map()
      );
      const found = new Map(withImages.map((d) => [d.question.id, d.question]));
      const passages = new Map(
        withImages.flatMap(({ question: q }) =>
          q.passageGroup && q.passageImageIds ? [[q.passageGroup, q.passageImageIds] as const] : []
        )
      );
      const fill = (d: ExamDraft): ExamDraft => {
        const got = found.get(d.question.id);
        const passageImageIds =
          got?.passageImageIds ??
          d.question.passageImageIds ??
          passages.get(d.question.passageGroup ?? '');
        if (!got && passageImageIds === d.question.passageImageIds) return d;
        return {
          ...d,
          question: {
            ...d.question,
            ...(got?.imageIds ? { imageIds: got.imageIds } : {}),
            ...(passageImageIds ? { passageImageIds } : {}),
          },
        };
      };
      const next = drafts.map(fill);
      setDraft((prev) => ({ ...prev, drafts: prev.drafts.map(fill) }));

      const used = new Set(matches.values());
      const extra = figures.filter((f) => f.images.length > 0 && !used.has(f)).map((f) => f.no);
      const left = next.flatMap((d, i) => (isImagePending(d) ? [i + 1] : []));
      const done = drafts.filter(isImagePending).length - left.length;
      setMatchNote(
        [
          figures.length === 0
            ? `Không tìm thấy "Câu 1", "Câu 2"... trong "${file.name}".`
            : `Đã ghép ảnh cho ${done} câu từ "${file.name}".`,
          left.length > 0 && `Chưa có ảnh: câu ${left.join(', ')}. Mở câu đó để gắn hình bằng tay.`,
          extra.length > 0 &&
            matches.size > 0 &&
            `File Word còn ảnh ở câu ${extra.join(', ')} mà JSON không đánh dấu có hình.`,
          doc.unsupportedImages > 0 &&
            `${doc.unsupportedImages} hình WMF/EMF không hiển thị được trên web, hãy chụp lại rồi gắn tay.`,
          failed > 0 && `${failed} ảnh không lưu được, bộ nhớ trình duyệt có thể đã đầy.`,
        ]
          .filter(Boolean)
          .join(' ')
      );
    } catch (err: unknown) {
      setMatchNote(err instanceof Error ? err.message : 'Không đọc được file Word.');
    } finally {
      setMatching(false);
    }
  };

  const importText = async () => {
    setError('');
    setSource(null);
    setBusy('Đang tách câu hỏi...');
    try {
      if (await importDocument(readMarkdown(rawText), 'Đề dán nhanh')) setRawText('');
    } catch (err: unknown) {
      reportError(err);
    } finally {
      setBusy('');
    }
  };

  const copyPrompt = async (vsat: boolean) => {
    const hint = subject === 'Tất cả' ? undefined : subject;
    await copyTextSafe(vsat ? buildVsatJsonPrompt(hint) : buildExamJsonExtractPrompt(undefined, hint));
    onNotify('Đã copy prompt. Dán vào Gemini hoặc ChatGPT kèm file đề, rồi dán kết quả về đây.');
  };

  const copyPackPrompt = async () => {
    await copyTextSafe(buildPackPrompt());
    onNotify('Đã copy prompt. Dán vào phần hướng dẫn của Claude Project, gửi đề, rồi dán JSON về đây.');
  };

  const sourceDrafts = drafts.filter((d) => source?.draftIds.includes(d.question.id));
  const willReread =
    source !== null &&
    !source.reread &&
    (sourceDrafts.length === 0 || sourceDrafts.some((d) => !hasCompleteBody(d)));

  const valid = drafts.filter((d) => getDraftIssues(d).length === 0);
  const invalidCount = drafts.length - valid.length;
  const counts = summarizeQuestionFormats(drafts.map((d) => d.question));
  const overflow = valid.length > freeSlots;
  const draftSubjects = [...new Set(drafts.map((d) => d.question.subject))];
  const examSubject: B00Subject | null = draftSubjects.length === 1 ? draftSubjects[0] : null;
  const defaultMinutes = getDefaultVsatMinutes(examSubject);
  const examMinutes = Math.max(
    1,
    Math.min(MAX_MINUTES, Math.round(Number(minutes)) || defaultMinutes)
  );

  /** Chỉ liệt kê kiến thức của câu lưu được; câu lỗi sửa xong sẽ hiện thêm. */
  const knowledge = useMemo(
    () =>
      [
        ...packItems,
        ...extractKnowledge(drafts.filter((d) => getDraftIssues(d).length === 0)),
      ].map((it) => ({ ...it, ...targets[it.id] })),
    [packItems, drafts, targets]
  );
  const duplicates = useMemo(
    () => findDuplicateKnowledge(knowledge, hacks, questions),
    [knowledge, hacks, questions]
  );
  // Lý thuyết trích từ từng câu thường dài và lặp ý nên để người dùng tự chọn
  const chosen = knowledge.filter(
    (it) => !duplicates.has(it.id) && (picks[it.id] ?? !(it.questionId && it.kind === 'theory'))
  );
  const pendingImageNos = drafts.flatMap((d, i) => (isImagePending(d) ? [i + 1] : []));

  const saveKnowledge = (): string => {
    if (chosen.length === 0) return '';
    onSaveKnowledge(toHubCards(chosen));
    return ` Đã nạp ${chosen.length} mục kiến thức vào Cheat Sheet Hub.`;
  };

  /** Xóa ảnh của các câu bị bỏ, trừ ảnh mà câu đã lưu hoặc câu nháp còn lại đang dùng. */
  const discardImages = (removed: ExamDraft[], kept: ExamDraft[]) => {
    const inUse = collectImageIds([...questions, ...kept.map((d) => d.question)]);
    const ids = [...collectImageIds(removed.map((d) => d.question))].filter((id) => !inUse.has(id));
    void deleteExamImages(ids).catch(() => undefined);
  };

  const save = () => {
    if (drafts.length === 0) {
      onNotify(saveKnowledge().trim());
      setDraft(EMPTY_DRAFT);
      return;
    }
    const base = title.trim() || 'Đề chưa đặt tên';
    // Trùng tên thì đánh số, tránh trộn hai đề khác nhau thành một
    const existing = appendTo ? examSets.find((s) => s.title === appendTo) : undefined;
    let name = existing?.title ?? base;
    if (!existing) {
      for (let n = 2; examSets.some((s) => s.title === name); n++) name = `${base} (${n})`;
    }
    onSave(
      valid.map(({ question: q, knowledge: curated }) => ({
        ...q,
        ...(curated ? { knowledgeCurated: true } : {}),
        ...(q.extraRights ? { extraRights: q.extraRights.filter((r) => r.trim()) } : {}),
        examTitle: name,
      })),
      {
        title: name,
        subject: existing && existing.subject !== examSubject ? null : examSubject,
        minutes: existing && !minutes ? existing.minutes : examMinutes,
        createdAt: existing?.createdAt || Date.now(),
      }
    );
    const added = saveKnowledge();
    const rest = drafts.filter((d) => !valid.includes(d));
    setDraft(
      rest.length > 0
        ? { ...draftState, title: name, drafts: rest, appendTo: name, packItems: [] }
        : EMPTY_DRAFT
    );
    setMatchNote('');
    setSource(null);
    onNotify(
      `Đã lưu ${valid.length} câu vào "${name}".${added}${rest.length > 0 ? ` Còn ${rest.length} câu cần sửa.` : ''}`
    );
  };

  const knowledgePanel = knowledge.length > 0 && (
    <KnowledgePackPanel
      items={knowledge}
      picked={new Set(chosen.map((it) => it.id))}
      duplicates={duplicates}
      questionNo={new Map(drafts.map((d, i) => [d.question.id, i + 1]))}
      onPick={(next) => setDraft((prev) => ({ ...prev, picks: { ...prev.picks, ...next } }))}
      onMove={(id, target) =>
        setDraft((prev) => ({ ...prev, targets: { ...prev.targets, [id]: target } }))
      }
      saveLabel={drafts.length > 0 ? 'Lưu Đề & Nạp Kiến Thức Đã Chọn' : 'Nạp Kiến Thức Đã Chọn'}
      canSave={drafts.length > 0 ? valid.length > 0 && !overflow && !matching : chosen.length > 0}
      onSave={save}
      onDiscard={drafts.length > 0 ? undefined : () => setDraft(EMPTY_DRAFT)}
    />
  );

  const textarea =
    'block w-full px-3 py-2 rounded-md border border-line bg-surface text-sm resize-y';

  return (
    <div className="space-y-5">
      <section className="nb-card p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-bold">Nạp đề thi</h2>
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

        {flow === 'file' && (
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!busy && e.dataTransfer.files.length > 0) {
                void importFiles(Array.from(e.dataTransfer.files));
              }
            }}
            className={`flex flex-col items-center justify-center gap-2 min-h-[160px] p-6 rounded-lg border-2 border-dashed text-center focus-within:outline-2 focus-within:outline-primary-ink ${
              dragging ? 'border-primary-ink bg-selected' : 'border-line-strong bg-canvas'
            } ${
              busy ? 'opacity-60' : 'cursor-pointer'
            }`}
          >
            <FileUp className="w-7 h-7 text-primary-ink" aria-hidden="true" />
            <span className="text-base font-semibold">Kéo thả hoặc chọn file đề</span>
            <span className="text-sm text-ink-muted max-w-[60ch]">
              Word (.docx), Markdown và JSON đọc ngay trên máy. PDF và ảnh chụp do Gemini đọc.
              Mỗi file tối đa 15 MB.
            </span>
            <input
              type="file"
              multiple
              accept={FILE_ACCEPT}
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
                onClick={() => void copyPackPrompt()}
                className="nb-btn nb-btn-soft px-4 text-sm"
              >
                <Copy className="w-4 h-4" />
                Copy Prompt Claude Project (b00-pack-v2)
              </button>
              <button
                type="button"
                onClick={() => void copyPrompt(true)}
                className="nb-btn nb-btn-soft px-4 text-sm"
              >
                <Copy className="w-4 h-4" />
                Copy prompt đề V-SAT 25 câu
              </button>
              <button
                type="button"
                onClick={() => void copyPrompt(false)}
                className="nb-btn nb-btn-soft px-4 text-sm"
              >
                <Copy className="w-4 h-4" />
                Copy prompt đề khác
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
              <span className="block text-xs text-ink-muted">
                Nhận cả JSON cũ và gói b00-pack-v2. Claude chia làm 2 phần thì dán nối tiếp cả hai, hoặc
                chọn cùng lúc 2 file.
              </span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!jsonText.trim()}
                onClick={() => void importJson(jsonText, 'Đề nhập JSON')}
                className="nb-btn nb-btn-primary px-5 text-sm disabled:opacity-50"
              >
                Đọc JSON
              </button>
              <label className="nb-btn nb-btn-soft px-4 text-sm min-h-[44px] focus-within:outline-2 focus-within:outline-primary-ink">
                <FileJson className="w-4 h-4" aria-hidden="true" />
                Chọn file .json
                <input
                  type="file"
                  multiple
                  accept=".json,application/json"
                  className="sr-only"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    if (files.length > 0) void importJsonFiles(files).catch(reportError);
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
                Dán được nhiều câu, bảng Markdown và đáp án ở cuối đề. Tối đa 60.000 ký tự mỗi lần.
              </span>
            </label>
            <button
              type="button"
              disabled={rawText.trim().length < 20 || Boolean(busy)}
              onClick={() => void importText()}
              className="nb-btn nb-btn-primary px-5 text-sm disabled:opacity-50"
            >
              <ClipboardPaste className="w-4 h-4" />
              Tách câu hỏi
            </button>
          </div>
        )}

        {busy && (
          <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-primary-ink" aria-hidden="true" />
            <span>{busy} Đề cần AI đọc có thể mất vài phút.</span>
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
        {source && !busy && (
          <div role="status" className="rounded-lg border border-warn bg-warn-soft p-4 space-y-3">
            <p className="text-sm">
              <strong className="text-warn-ink">{source.name}: </strong>
              {source.note}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void normalizeWithAi()}
                className="nb-btn nb-btn-soft px-4 text-sm"
              >
                <Sparkles className="w-4 h-4" />
                Nhờ AI chuẩn hóa lại
              </button>
              <span className="text-xs text-ink-muted">
                {willReread
                  ? 'AI tách lại cả đề, thay các câu vừa tách, rồi giải câu thiếu đáp án.'
                  : 'AI giải câu thiếu đáp án và viết lời giải, lý thuyết gốc, hack nhớ, bẫy. Đáp án có sẵn được giữ nguyên.'}{' '}
                Bạn cũng có thể tự sửa bên dưới.
              </span>
            </div>
          </div>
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
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_auto] gap-3">
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold">Tên đề</span>
                <input
                  value={title}
                  maxLength={80}
                  disabled={appendTo !== undefined}
                  onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                  className="block w-full px-3 rounded-md border border-line bg-surface text-sm disabled:text-ink-muted"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold">Môn</span>
                <select
                  value={examSubject ?? ''}
                  onChange={(e) => {
                    const next = e.target.value as B00Subject;
                    setDraft((prev) => ({
                      ...prev,
                      drafts: prev.drafts.map((d) => ({
                        ...d,
                        question: { ...d.question, subject: next },
                      })),
                      packItems: prev.packItems.map((it) => ({
                        ...it,
                        subject: next,
                        chapter: resolveHubChapter(next, it.chapter, `${it.title} ${it.content}`),
                      })),
                      targets: {},
                    }));
                  }}
                  className="block w-full px-3 rounded-md border border-line bg-surface text-sm"
                >
                  {!examSubject && (
                    <option value="" disabled>
                      Nhiều môn
                    </option>
                  )}
                  {SUBJECT_FILTERS.filter((s) => s !== 'Tất cả').map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold">Số phút</span>
                <input
                  type="number"
                  min={1}
                  max={MAX_MINUTES}
                  value={minutes}
                  placeholder={String(defaultMinutes)}
                  onChange={(e) => setDraft((prev) => ({ ...prev, minutes: e.target.value }))}
                  className="block w-full sm:w-24 px-3 rounded-md border border-line bg-surface font-mono text-sm"
                />
              </label>
            </div>
            {appendTo && (
              <p className="text-sm text-ink-muted">Các câu sửa xong sẽ vào tiếp đề “{appendTo}”.</p>
            )}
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
            {pendingImageNos.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <label
                  className={`nb-btn nb-btn-soft px-3 text-sm min-h-[44px] focus-within:outline-2 focus-within:outline-primary-ink ${
                    matching ? 'opacity-60' : ''
                  }`}
                >
                  {matching && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  📎 Ghép ảnh từ file .docx gốc
                  <input
                    type="file"
                    accept=".docx"
                    disabled={matching}
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void attachDocxImages(file);
                    }}
                  />
                </label>
                <span className="text-sm text-ink-muted">
                  {pendingImageNos.length} câu có hình chưa ghép ảnh: câu {pendingImageNos.join(', ')}.
                </span>
              </div>
            )}
            {matchNote && (
              <p role="status" className="text-sm">
                {matchNote}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {knowledge.length === 0 && (
                <button
                  type="button"
                  disabled={valid.length === 0 || overflow || matching}
                  onClick={save}
                  className="nb-btn nb-btn-primary px-5 text-sm disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  Lưu {valid.length} câu vào ngân hàng
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  discardImages(drafts, []);
                  setDraft(EMPTY_DRAFT);
                  setSource(null);
                  setMatchNote('');
                }}
                className="nb-btn nb-btn-soft px-4 text-sm"
              >
                Bỏ bản xem trước
              </button>
            </div>
          </div>
          {knowledgePanel}
          <ol className="space-y-2">
            {drafts.map((d, i) => (
              <DraftEditor
                key={d.question.id}
                index={i}
                draft={d}
                onChange={(next) =>
                  setDraft((prev) => ({
                    ...prev,
                    drafts: prev.drafts.map((x) =>
                      x.question.id === d.question.id ? next : syncPassage(x, d, next)
                    ),
                  }))
                }
                onRemove={() => {
                  const kept = drafts.filter((x) => x.question.id !== d.question.id);
                  discardImages([d], kept);
                  setDraft((prev) => (kept.length > 0 ? { ...prev, drafts: kept } : EMPTY_DRAFT));
                }}
              />
            ))}
          </ol>
        </section>
      )}

      {drafts.length === 0 && knowledgePanel}

      <section className="nb-card p-4 sm:p-6 space-y-3">
        <h2 className="text-base font-bold">Đề đã lưu</h2>
        {syncStatus}
        {examSets.length === 0 ? (
          <p className="text-sm text-ink-muted">Chưa có đề nào. Nhập đề đầu tiên ở phía trên.</p>
        ) : (
          <ul className="divide-y divide-line">
            {examSets.map((s) => (
              <li key={s.title} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{s.title}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                    {s.subject && <SubjectBadge subject={s.subject} />}
                    {s.count} câu, {s.minutes} phút
                  </span>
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
                      Vào phòng thi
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
