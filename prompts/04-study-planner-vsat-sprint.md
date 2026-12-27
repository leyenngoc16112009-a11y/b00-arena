# Task: Xây dựng Study Planner & Dynamic Exam Countdown (Mục tiêu gần nhất: VSAT 15/01/2027)

**Skill kích hoạt:** Sử dụng `ui-ux-pro-max-skill` cho giao diện Dashboard & Planner.

## Mục tiêu
Nâng cấp `HubDashboardWorkspace.tsx` thành một **Study Planner thông minh**, cho phép tự thêm/sửa/xóa các mốc lịch thi và tự động tạo lộ trình nước rút cho kỳ thi VSAT ngày **15/01/2027**.

## Yêu cầu thực hiện
1. **Quản lý Lịch Thi Linh Hoạt (Editable Exam Schedule):**
   - Tạo module quản lý danh sách kỳ thi lưu trong `localStorage` và đồng bộ qua `appsScript.ts`.
   - Khởi tạo sẵn 3 mốc mặc định (người dùng có thể bấm **+ Thêm lịch thi**, **Sửa ngày/tên**, **Xóa**, hoặc **Đặt làm mục tiêu chính**):
     - `VSAT Đợt 1 (Ưu tiên)` — **2027-01-15**
     - `VSAT Đợt 2` — **2027-02-20** (có thể chỉnh sửa)
     - `THPTQG Khối B00` — **2027-06-26** (có thể chỉnh sửa)
   - Hiển thị Countdown Card nổi bật cho kỳ thi gần nhất (số ngày còn lại + thanh tiến độ nước rút).
2. **Lộ trình nước rút VSAT 15/01 (Sprint Study Planner):**
   - Tự động chia quỹ thời gian từ ngày hiện tại đến ngày thi thành 3 chặng rõ ràng:
     - **Chặng 1 (Tổng ôn Lý thuyết + Bẫy & Hack nhớ):** Quét các chuyên đề trọng số cao Toán–Hóa–Sinh.
     - **Chặng 2 (Luyện đề VSAT bấm giờ):** Tập trung 4 dạng câu hỏi đặc thù (`mcq4`, `tf4`, `match`, `short`).
     - **Chặng 3 (3 ngày cuối — Vá lỗ hổng):** Chỉ giải lại câu sai trong `RetestErrorLogWorkspace` và Blurting Cheat Sheet.
   - **Daily Checklist thông minh:** Cho phép tick hoàn thành nhiệm vụ học trong ngày (gắn link nhảy thẳng sang bài tập/lý thuyết/đề thi tương ứng), có bộ lọc theo môn (Toán/Hóa/Sinh) và theo dõi Syllabus gắn % trọng số ra đề.
3. Chạy `npm run build` và test CRUD lịch thi.
4. Commit với message: `feat: add editable Exam Countdown and VSAT 15/01 Sprint Study Planner`.
