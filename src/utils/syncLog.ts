/** Nhật ký chẩn đoán của lượt đồng bộ gần nhất. Không bao giờ ghi PIN, API key hay nội dung dữ liệu. */
const MAX_LINES = 200;
let lines: string[] = [];

export function startSyncLog(): void {
  lines = [];
}

export function logSync(line: string): void {
  if (lines.length < MAX_LINES) lines.push(line);
}

/** In ra console và trả về các dòng để hiện trong chi tiết đồng bộ. */
export function finishSyncLog(): string[] {
  console.info(`[B00 Sync]\n${lines.join('\n')}`);
  return lines;
}
