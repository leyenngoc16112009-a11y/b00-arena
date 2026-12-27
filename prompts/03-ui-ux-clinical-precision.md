# Task: Redesign toàn bộ giao diện theo chuẩn Clinical Precision Workspace

**Skill kích hoạt:** Hãy sử dụng `ui-ux-pro-max-skill` để thiết kế lại UI/UX cho toàn bộ ứng dụng.

## Mục tiêu
Đồng bộ chất lượng giao diện với IMAT Arena: sắc nét, dễ đọc trong phiên học dài 4–5 tiếng, phân mã màu rõ ràng cho 3 môn B00 và tối ưu thao tác trên cả Laptop lẫn iPad.

## Yêu cầu thực hiện
1. **Typography & CSS Audit (`index.html`, `src/index.css`):**
   - Nhúng và áp dụng font **Be Vietnam Pro** (weights 400, 500, 600, 700) làm font chính toàn app; dùng `JetBrains Mono` cho đồng hồ bấm giờ, mã đề và số liệu.
   - Audit `src/index.css`: dọn sạch các class `lite-mode` thừa hoặc inline style chồng chéo. Chuẩn hóa CSS variables cho Light/Dark mode với độ tương phản chữ đạt chuẩn WCAG AA+.
2. **Hệ thống mã màu B00 nhất quán:**
   - **Toán:** Indigo / Cobalt (`#4F46E5`)
   - **Hóa:** Emerald / Teal (`#059669`)
   - **Sinh:** Rose / Amber (`#E11D48`)
   - Áp dụng đồng bộ cho badge môn học, thanh tiến độ, thẻ đề thi và Cheat Sheet.
3. **Cấu trúc Navigation gọn gàng (`src/App.tsx`, `HeaderModals.tsx`):**
   - Gom thanh điều hướng thành 5 khu vực chính rõ ràng:
     1. **Study Planner & Hub** (Lịch thi, đếm ngược, lộ trình ngày)
     2. **Đấu Trường B00** (Add đề, Giải đề, Error Log & Retest)
     3. **Lý Thuyết & Cheat Sheet Hub** (Công thức, Hack nhớ, Bẫy hay sai, Feynman)
     4. **Phòng Lab 3D/Sim** (Mô phỏng Toán–Hóa–Sinh)
     5. **Thư Viện** (PDF Reader, Drive, Micro-Video, XPS)
4. Chạy `npm run build` kiểm tra không lỗi layout/TS.
5. Commit với message: `style: redesign UI/UX to Clinical Precision Workspace with Be Vietnam Pro`.
