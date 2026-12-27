import type { MicroLesson, MicroLessonNote5 } from '../types/b00';

export function buildDefaultNote5FromLesson(lesson: MicroLesson): MicroLessonNote5 {
  return {
    overview: lesson.essence,
    mechanism: lesson.formulaCore,
    problemTypes: lesson.quickExample,
    examTraps: lesson.examTrap,
    threeLineTakeaway: `• Hiểu gốc: ${lesson.topic} (${lesson.subject}).\n• Ghi nhớ trục chính: ${lesson.clozeKeywords.slice(0, 3).join(' · ')}.\n• Tránh mất điểm oan bằng cách rà soát lại hộp bẫy trước khi khoanh đáp án.`,
  };
}

export function mergeTwoNotes5(
  current: MicroLessonNote5,
  incoming: MicroLessonNote5
): MicroLessonNote5 {
  const joinBlock = (a: string, b: string) => {
    const tA = a.trim();
    const tB = b.trim();
    if (!tA) return tB;
    if (!tB) return tA;
    return `${tA}\n\n— Bổ sung từ Video —\n${tB}`;
  };
  return {
    overview: joinBlock(current.overview, incoming.overview),
    mechanism: joinBlock(current.mechanism, incoming.mechanism),
    problemTypes: joinBlock(current.problemTypes, incoming.problemTypes),
    examTraps: joinBlock(current.examTraps, incoming.examTraps),
    threeLineTakeaway: joinBlock(current.threeLineTakeaway, incoming.threeLineTakeaway),
    videoTitle: incoming.videoTitle || current.videoTitle,
    updatedAt: incoming.updatedAt || new Date().toLocaleString('vi-VN'),
  };
}
