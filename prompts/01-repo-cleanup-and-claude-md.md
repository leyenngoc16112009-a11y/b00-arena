# Task: Dọn dẹp repo & Tạo CLAUDE.md chuẩn hóa cho B00 Arena

## Mục tiêu
Loại bỏ rác AI Studio, tối ưu dung lượng repo và tạo file `CLAUDE.md` ở root để mọi phiên Claude Code sau tuân thủ tuyệt đối kiến trúc của dự án.

## Yêu cầu thực hiện
1. **Dọn dẹp file thừa:**
   - Xóa hoàn toàn thư mục `.aistudio/`, `public/assets/aistudio/`, và `dist/`.
   - Thêm `dist/`, `.aistudio/`, `.env`, `logs/`, và `.queue-done.log` vào `.gitignore`.
   - Kiểm tra 3 file `favicon.ico` (root, `public/`, `dist/`). Chỉ giữ lại 1 file duy nhất trong `public/favicon.ico` (nếu nặng > 50KB, tạo phiên bản tối ưu hoặc SVG favicon `public/favicon.svg` và cập nhật `index.html`).
2. **Tạo `CLAUDE.md` ở root:**
   - Đọc `.agents/skills/b00-arena-rules/SKILL.md` và tổng hợp thành `CLAUDE.md` ngắn gọn, rõ ràng gồm:
     - Tech stack: React + Vite + TypeScript + Tailwind CSS + Google Apps Script Cloud Sync.
     - Quy tắc bắt buộc: Luôn dùng component `MathText.tsx` để render LaTeX/công thức hóa học; không phá vỡ schema 4 dạng câu hỏi VSAT (`mcq4`, `tf4`, `match`, `short`); không làm hỏng endpoint sync trong `src/utils/appsScript.ts`.
     - Quy tắc UI: Phong cách Clinical Precision Workspace, font `Be Vietnam Pro`, tương phản cao, responsive cho Laptop & iPad.
3. **Kiểm tra:**
   - Chạy `npm run build` đảm bảo không có lỗi TypeScript/Vite.
   - Commit với message: `chore: clean up AI Studio artifacts and add CLAUDE.md`.
