# Task: Xây dựng Tab Lịch Sử Làm Bài (Exam Attempt History) chi tiết & Xem lại bài cũ

**Skill kích hoạt:** Sử dụng `ui-ux-pro-max` cho giao diện Lịch Sử Làm Bài và So Sánh Tiến Bộ.

## Mục tiêu
Lưu lại trọn vẹn mọi lượt làm bài (V-SAT & THPTQG) để người dùng có thể xem lại bất kỳ bài nào đã nộp: xem chi tiết đáp án mình đã chọn vs đáp án đúng, thời gian làm, giải thích 4 tầng, và làm lại để so sánh điểm giữa các lần.

## Yêu cầu thực hiện

### 1. Lưu trữ Lịch Sử Lượt Làm Bài (Attempt History Storage)
- Mỗi khi người dùng bấm **Nộp bài** (cả chế độ Bấm giờ lẫn Không bấm giờ), tự động lưu một bản ghi `ExamAttempt` đầy đủ vào `localStorage` và đồng bộ qua `appsScript.ts` (giữ nhẹ bằng cách lưu `examId`, `examTitle`, `subject`, `submittedAt` theo giờ UTC+7, `mode`, `durationSeconds`, `score150`, `score10`, `percentile`, `partBreakdown`, `userAnswers`, `flaggedIds`, `debriefNote`).
- Hỗ trợ lưu nhiều lần làm cho cùng 1 bộ đề (`Lần 1`, `Lần 2`, `Lần 3`...) để theo dõi tiến bộ.

### 2. Giao diện Tab "Lịch Sử Làm Bài" trong Đấu Trường B00 (`ArenaWorkspace.tsx`)
- Thêm tab **Lịch sử làm bài** ngay cạnh **Làm đề** và **Error Log** (đồng thời gắn nút xem nhanh từ `Study Planner & Hub`).
- **Bộ lọc & Thống kê nhanh phía trên:**
  - Lọc theo Môn (`Tất cả` | `Toán` | `Hóa` | `Sinh`), Chế độ (`Bấm giờ` | `Tự luyện`), hoặc tìm theo tên đề.
  - Hiển thị 3 chỉ số tổng quan: Tổng số đề đã làm, Điểm trung bình (thang 150 & thang 10), và Xu hướng điểm gần đây.
- **Danh sách các lượt làm bài:**
  - Mỗi dòng/thẻ hiển thị rõ: Ngày giờ làm (UTC+7), Tên đề + số lần làm (`Lần 2`), Badge môn học, Điểm **X/150 → Y/10 (Top Z%)**, Thời gian làm bài, và mũi tên so sánh tăng/giảm điểm so với lần làm trước của cùng đề đó (nếu có).
  - Các nút thao tác trực tiếp trên từng lượt làm:
    - **`👁️ Xem lại bài làm`**: Mở lại đúng màn hình Kết Quả & Chi Tiết Từng Câu của lượt thi đó (hiển thị chính xác phương án đã chọn, đáp án đúng, giải thích 4 tầng, thẻ Đúc kết & link nhảy sang Lý thuyết).
    - **`🔄 Làm lại đề này`**: Mở màn hình cấu hình thi lại từ đầu (hoặc chọn **Chỉ làm lại các câu sai của lần này** với chế độ Che đáp án).
    - **`🗑️ Xóa lượt này`** (có hộp thoại xác nhận).

### 3. Kiểm tra
- Chạy `npm run lint` và `npm run build` đảm bảo không lỗi TypeScript/Vite.
- Commit với message: `feat: add detailed Exam Attempt History with full review and retake support`.
