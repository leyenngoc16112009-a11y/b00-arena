# B00 Arena

Web app ôn thi khối B00 (Toán – Hóa – Sinh) cho VSAT và THPTQG. Giao diện và nội dung bằng tiếng Việt.

## Tech stack
- React 19 + Vite 8 + TypeScript + Tailwind CSS v4 (token và class dùng chung ở `src/index.css`, không có `tailwind.config`).
- `server.ts`: Express, giữ Gemini/YouTube API key phía server, phục vụ `/api/*`.
- Google Apps Script Cloud Sync qua `src/utils/appsScript.ts`; dữ liệu cục bộ ở `localStorage`, file PDF ở IndexedDB.
- KaTeX và pdf.js nạp từ CDN trong `index.html`.

## Lệnh
- `npm run dev`: chạy app và API tại http://localhost:3000
- `npm run build`: chỉ bundle, **không** kiểm tra kiểu
- `npm run lint`: `tsc --noEmit`

Trước khi commit phải chạy sạch cả `npm run lint` và `npm run build`.

## Bản đồ code
- `src/App.tsx`: state toàn cục, điều hướng, payload đồng bộ (`buildSyncPayload` / `applySyncPayload`)
- `src/components/*Workspace.tsx`: từng khu vực màn hình; `src/components/sims/`: mô phỏng
- `src/data/`: nội dung tĩnh; `src/types/b00.ts`: mọi type dùng chung

## Quy tắc bắt buộc
1. **Công thức:** luôn render LaTeX/công thức hóa học bằng `MathText` (`src/components/MathText.tsx`). Không gọi KaTeX trực tiếp trong component, không dùng `dangerouslySetInnerHTML`.
2. **Schema câu hỏi:** không đổi tên, xóa hay đổi nghĩa 4 dạng trong `ArenaQuestionFormat`. Trường mới trên `ArenaQuestion` phải là optional để đề đã lưu vẫn đọc được.

   | `format` | Dạng | Trường đáp án |
   |---|---|---|
   | `mcq4` | 4 chọn 1 | `options`, `correctIndex` |
   | `tf4` | Đúng/Sai 4 ý | `statements[{text, answer}]` |
   | `match` | Ghép nối | `pairs[{left, right}]` |
   | `short` | Trả lời ngắn | `answer`, `acceptedAnswers` |

3. **Cloud sync:** mọi request đi qua `callB00AppsScript` (POST, `text/plain` để tránh CORS preflight). Backend triển khai riêng, nên không đổi:
   - Khóa `B00_AppSync`, sheet `Error_Log`.
   - Tên action: `saveSyncData`, `getSyncData`, `logError`, `listDriveFiles`, `getCalendarEvents`, `getDriveFileBase64`, `getXpsCatalog`, `getXpsCourse`, `getDriveAssets`.
   - Các trường đang có trong sync payload; chỉ thêm trường mới, và cập nhật cả hai hàm build/apply.
4. **Dữ liệu người dùng:** giữ nguyên các khóa `b00_*` (đặc biệt `b00_persistent_config_v1`, `b00_ai_cache_v1`). Không bao giờ gọi `localStorage.clear()`.
5. **Gemini:** giữ cơ chế xoay vòng nhiều key và cache. Không đưa API key Gemini vào code client.
6. **Lịch:** chỉ hiển thị sự kiện thật từ `getCalendarEvents`, không tự sinh sự kiện ảo.
7. **Tra công thức:** `FormulaDrawer` mở đè lên trang, không dừng đồng hồ hay mất đáp án đang chọn; khóa khi Thi thử, mở lại sau khi nộp.
8. Không hardcode đường dẫn `github.io`.

## Quy tắc UI: Clinical Precision Workspace
- Sắc nét, gọn, ít trang trí; ưu tiên đọc thoải mái trong phiên học 4–5 tiếng.
- Font `Be Vietnam Pro` cho toàn app; `JetBrains Mono` cho đồng hồ, mã đề, số liệu.
- Tương phản chữ tối thiểu WCAG AA ở cả Light và Dark mode. Dùng CSS variables trong `src/index.css`, không hardcode màu.
- Mỗi môn một màu nhất quán, luôn kèm nhãn chữ, không chỉ dựa vào màu.
- Responsive cho Laptop và iPad (dọc và ngang); vùng chạm tối thiểu 44px, không có tính năng chỉ dùng được bằng hover.
- Vùng đọc dài rộng tối đa khoảng 740px. Cảnh báo bẫy luôn dùng nhãn `⚠️ Bẫy đề thi:`.

**Thứ tự ưu tiên:** phần UI ở đây thay thế mục 1 (Neo-Brutalist Notebook) của `.agents/skills/b00-arena-rules/SKILL.md`. Mục 2 (bảo vệ logic) của file đó vẫn hiệu lực. CSS hiện tại còn mang style Notebook cho tới khi redesign xong; đừng mở rộng thêm style cũ.
