import type { ArenaQuestion } from '../types/b00';
import { flattenTables } from './textTables';
import { buildLessonTag, slugifyAnkiTag } from './youtubeHelper';

/** Anki đọc HTML và dùng \( \) cho MathJax, nên phải escape chữ và đổi dấu $. */
function toAnkiCell(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\$\$([\s\S]+?)\$\$/g, '\\[$1\\]')
    .replace(/\$([^$\n]+?)\$/g, '\\($1\\)')
    .replace(/\t/g, ' ')
    .replace(/\r?\n/g, '<br>')
    .trim();
}

function describeAnswer(q: ArenaQuestion): string {
  if (q.format === 'mcq4') {
    const i = q.correctIndex ?? 0;
    return `${'ABCD'[i]}. ${q.options?.[i] ?? ''}`;
  }
  if (q.format === 'tf4') {
    return (q.statements ?? [])
      .map((s, i) => `Ý ${'abcd'[i]}: ${s.answer ? 'ĐÚNG' : 'SAI'}`)
      .join('\n');
  }
  if (q.format === 'match') return (q.pairs ?? []).map((p) => `${p.left} ↔ ${p.right}`).join('\n');
  return q.answer ?? '';
}

function describeFront(q: ArenaQuestion): string {
  const parts = [q.passage, q.question].map((t) => t && flattenTables(t));
  if (q.format === 'mcq4') parts.push(...(q.options ?? []).map((o, i) => `${'ABCD'[i]}. ${o}`));
  if (q.format === 'tf4') parts.push(...(q.statements ?? []).map((s) => s.text));
  if (q.format === 'match') parts.push(...(q.pairs ?? []).map((p) => p.left));
  return parts.filter(Boolean).join('\n');
}

export function buildQuestionsAnkiTsv(questions: ArenaQuestion[]): string {
  const rows = questions.map((q) => {
    const back = [
      `Đáp án: ${describeAnswer(q)}`,
      `Lời giải: ${flattenTables(q.explanation)}`,
      q.theoryCore && `Lý thuyết gốc: ${q.theoryCore}`,
      q.memoryHack && `Hack nhớ: ${q.memoryHack}`,
      q.trapAlert && `⚠️ Bẫy đề thi: ${q.trapAlert}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    return [
      toAnkiCell(describeFront(q)),
      toAnkiCell(back),
      buildLessonTag(q.subject, q.topic),
    ].join('\t');
  });
  return ['#separator:tab', '#html:true', '#tags column:3', ...rows].join('\n');
}

export function downloadQuestionsAnkiTsv(questions: ArenaQuestion[], name: string): void {
  const blob = new Blob([buildQuestionsAnkiTsv(questions)], {
    type: 'text/tab-separated-values;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Anki_B00_${slugifyAnkiTag(name).slice(0, 40) || 'CauSai'}.tsv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
