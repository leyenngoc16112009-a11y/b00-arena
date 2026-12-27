# Task: Tách dữ liệu khỏi các Workspace nặng để dễ bảo trì

## Mục tiêu
Giảm dung lượng các file component quá lớn (`XpsCoursesWorkspace.tsx`, `MicroVideoWorkspace.tsx`, `ArenaWorkspace.tsx`, `HubDashboardWorkspace.tsx`) bằng cách tách dữ liệu tĩnh và helper sang `src/data/` và `src/utils/`, giữ nguyên 100% tính năng hiện có.

## Yêu cầu thực hiện
1. Quét các file trong `src/components/`:
   - `XpsCoursesWorkspace.tsx` (128KB) -> tách toàn bộ mảng dữ liệu khóa học/bài giảng sang `src/data/xpsData.ts`.
   - `MicroVideoWorkspace.tsx` (84KB) -> tách danh sách video/chuyên đề sang `src/data/microVideosData.ts`.
   - `ArenaWorkspace.tsx` (63KB) -> tách bộ đề mẫu / constant cấu hình dạng câu hỏi sang `src/data/arenaPresets.ts`.
2. Giữ nguyên export types trong `src/types/b00.ts`, không thay đổi logic lưu `localStorage` hay cấu trúc đồng bộ Apps Script.
3. Chạy `npm run build` xác nhận build sạch không lỗi.
4. Commit với message: `refactor: extract static data from heavy workspace components`.
