export function normalizeSearchText(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export function stripTagsPlain(text: string): string {
  return text.replace(/<\/?[^>]+>/g, '');
}

export async function copyTextSafe(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

// Khác stripTagsPlain: gỡ <strong> trước, nên không nuốt chữ trong chuỗi kiểu "x < 5 <strong>y</strong>".
export function stripStrongAndTags(text: string): string {
  return text.replace(/<\/?strong>/gi, '').replace(/<[^>]+>/g, '');
}
