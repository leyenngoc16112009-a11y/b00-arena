import type { ArenaQuestion, QuestionLayers } from '../types/b00';
import { DEFAULT_ARENA_QUESTIONS } from './b00Content';

/** Tầng 2–4 của thẻ giải thích cho DEFAULT_ARENA_QUESTIONS. Từ khóa của bẫy viết HOA để chế độ Blurting che đúng chỗ. */
const DEFAULT_QUESTION_LAYERS: Record<string, Required<Omit<QuestionLayers, 'detailedSolution'>>> = {
  'b00-t1': {
    theoryCore: 'Hàm số đạt cực tiểu tại x₀ khi f′ đổi dấu từ âm sang dương qua x₀. Giá trị cực tiểu là y(x₀).',
    memoryHack: 'Âm sang dương là đáy thung lũng (cực tiểu); dương sang âm là đỉnh núi (cực đại).',
    trapAlert: 'Đề hỏi GIÁ TRỊ cực tiểu (y = −2), không hỏi ĐIỂM cực tiểu (x = 2). Hai số này đều có trong phương án.',
  },
  'b00-t2': {
    theoryCore: 'Bài toán tối ưu: lập hàm một biến, tìm miền xác định thực tế, giải f′ = 0 rồi so sánh giá trị.',
    memoryHack: 'Hộp cắt từ tấm vuông cạnh a luôn đạt thể tích lớn nhất khi x = a/6. Ở đây 12/6 = 2.',
    trapAlert: 'Quên ĐIỀU KIỆN 0 < x < 6 nên nhận cả x = 6, khi đó đáy hộp bằng 0.',
  },
  'b00-t3': {
    theoryCore: 'Diện tích giữa hai đồ thị: $S = \\int_a^b |f(x) - g(x)|\\,dx$, với a, b là hoành độ giao điểm.',
    memoryHack: 'Parabol y = x² cắt đường thẳng tại x₁, x₂ thì S = |x₂ − x₁|³/6. Ở đây 2³/6 = 4/3.',
    trapAlert: 'Quên TRỊ TUYỆT ĐỐI, lấy đường dưới trừ đường trên nên ra diện tích âm.',
  },
  'b00-t4': {
    theoryCore: 'So sánh d(I, (P)) với R: nhỏ hơn thì cắt theo đường tròn, bằng thì tiếp xúc, lớn hơn thì không cắt.',
    memoryHack: 'Bộ ba 3–4–5: khoảng cách 3, bán kính mặt cầu 5, suy ngay bán kính giao tuyến 4.',
    trapAlert: 'Đọc tâm mặt cầu phải ĐỔI DẤU: (y + 2)² cho tung độ −2. Vế phải 25 là R BÌNH PHƯƠNG, không phải R.',
  },
  'b00-t5': {
    theoryCore: 'Góc giữa đường và mặt tính qua sin vì vectơ chỉ phương và vectơ pháp tuyến phụ góc với góc cần tìm.',
    memoryHack: 'Cùng loại dùng cos, khác loại dùng sin.',
    trapAlert: 'Thấy tích vô hướng là chọn cos theo phản xạ. ĐƯỜNG với MẶT phải dùng SIN.',
  },
  'b00-t6': {
    theoryCore: 'P(A | B) là xác suất của A trên không gian mẫu đã thu hẹp còn B.',
    memoryHack: 'Đọc "biết rằng" là cập nhật lại hộp trước, rồi mới đếm.',
    trapAlert: 'Rút KHÔNG HOÀN LẠI nên mẫu số còn 9, không phải 10. Cũng đừng nhân thêm P(Xanh₁) vì đó là xác suất giao.',
  },
  'b00-t7': {
    theoryCore: 'Trung bình của mẫu ghép nhóm là trung bình có trọng số: mỗi giá trị đại diện nhân với tần số nhóm.',
    memoryHack: 'Trung bình luôn lệch về nhóm đông hơn. Nhóm 7 điểm đông hơn nên kết quả phải nhỏ hơn 8.',
    trapAlert: 'Lấy (7 + 9)/2 = 8 vì quên TẦN SỐ của từng nhóm.',
  },
  'b00-t8': {
    theoryCore: 'Khối tròn xoay quanh Ox: $V = \\pi \\int_a^b [f(x)]^2\\,dx$.',
    memoryHack: 'Xoay thì có π và có bình phương; thiết diện S(x) thì không có cả hai.',
    trapAlert: 'Quên nhân SỐ PI nên chọn 8, hoặc quên BÌNH PHƯƠNG hàm số.',
  },
  'b00-h1': {
    theoryCore: 'Ester của phenol thủy phân sinh phenol, phenol có tính acid nên phản ứng tiếp với NaOH.',
    memoryHack: 'Thấy –COO–C₆H₅ là nhân đôi NaOH: hai muối và một nước.',
    trapAlert: 'Áp dụng tỉ lệ 1 : 1 như ester của ALCOHOL. Ester của PHENOL cần tỉ lệ 1 : 2.',
  },
  'b00-h2': {
    theoryCore: 'Trong pin, kim loại có E° nhỏ hơn là anode (cực âm, bị oxi hóa). E°pin = E°cathode − E°anode.',
    memoryHack: 'Electron đi theo bảng chữ cái: Anode sang Cathode.',
    trapAlert: 'Nhầm chiều ELECTRON (Zn sang Cu) với chiều DÒNG ĐIỆN quy ước (Cu sang Zn).',
  },
  'b00-h3': {
    theoryCore: 'Định luật Faraday: n(e) = I·t/F với F = 96500 C/mol; mỗi Cu²⁺ nhận 2 electron.',
    memoryHack: '96500 chia 5 bằng 19300: thấy t = 1930 s và I = 5 A là n(e) = 0,1 mol.',
    trapAlert: 'Quên chia cho HAI ELECTRON nên ra 6,4 gam; hoặc quên đổi thời gian sang GIÂY.',
  },
  'b00-h4': {
    theoryCore: 'Phản ứng biuret cần ít nhất 2 liên kết peptide để tạo phức tím với Cu(OH)₂.',
    memoryHack: '"Tri" trở lên mới "tím".',
    trapAlert: 'DIPEPTIDE không có phản ứng biuret dù cũng là peptide. Đếm số gốc amino acid trước khi chọn.',
  },
  'b00-h5': {
    theoryCore: 'Nước bromine oxi hóa nhóm –CHO. Fructose là ketose, chỉ tráng bạc được nhờ chuyển thành glucose trong môi trường kiềm.',
    memoryHack: 'Bromine chỉ "ăn" Glucose; Fructose đứng nhìn.',
    trapAlert: 'Thấy fructose TRÁNG BẠC rồi suy ra nó làm mất màu nước bromine. Nước bromine không có MÔI TRƯỜNG KIỀM nên không xảy ra chuyển hóa.',
  },
  'b00-h6': {
    theoryCore: 'Phương trình Henderson–Hasselbalch: pH = pKa + lg([A⁻]/[HA]).',
    memoryHack: 'Nửa đường thì pH bằng pKa.',
    trapAlert: 'Nhầm điểm NỬA TƯƠNG ĐƯƠNG (pH = 4,76) với điểm TƯƠNG ĐƯƠNG (pH = 8,72).',
  },
  'b00-h7': {
    theoryCore: 'Trùng hợp cộng các monomer có liên kết đôi; trùng ngưng tách phân tử nhỏ như H₂O. Tơ bán tổng hợp có gốc từ polymer thiên nhiên.',
    memoryHack: 'Visco và acetate cùng mẹ cellulose nên chỉ là "bán" tổng hợp.',
    trapAlert: 'Coi tơ visco là tơ TỔNG HỢP vì được sản xuất trong nhà máy. Nguồn gốc cellulose khiến nó là tơ BÁN TỔNG HỢP.',
  },
  'b00-h8': {
    theoryCore: 'Phương pháp tăng giảm khối lượng: 1 mol Fe tan, 1 mol Cu bám, chất rắn tăng 64 − 56 = 8 gam.',
    memoryHack: 'Fe đổi Cu: mỗi mol lãi 8 gam.',
    trapAlert: 'Nhầm khối lượng TĂNG THÊM (0,8 g) với khối lượng Cu BÁM VÀO (6,4 g).',
  },
  'b00-s1': {
    theoryCore: 'N = 2L/3,4; %A + %G = 50%; H = 2A + 3G.',
    memoryHack: 'A–T hai tay, G–C ba tay. Cũng có thể tính nhanh H = N + G = 3000 + 900.',
    trapAlert: 'Lấy N = L/3,4 = 1500 là số nucleotide của MỘT MẠCH. DNA mạch kép phải NHÂN ĐÔI.',
  },
  'b00-s2': {
    theoryCore: 'Operon Lac gồm P, O và lacZ, lacY, lacA. Gene lacI nằm ngoài operon và luôn tạo protein ức chế.',
    memoryHack: 'Hỏng P là mất công tắc (tắt hẳn); hỏng O là mất phanh (chạy mãi).',
    trapAlert: 'Đảo hậu quả của hai đột biến: hỏng P thì TẮT, hỏng O thì BẬT liên tục. Gene lacI nằm NGOÀI operon.',
  },
  'b00-s3': {
    theoryCore: 'Mỗi loại giao tử hoán vị chiếm f/2, mỗi loại giao tử liên kết chiếm (1 − f)/2.',
    memoryHack: 'Giao tử giống nhiễm sắc thể gốc là "nhiều", giao tử lạ là "ít".',
    trapAlert: 'Kiểu gene DỊ HỢP CHÉO Ab/aB nên AB là giao tử HOÁN VỊ (12%), không phải giao tử liên kết (38%).',
  },
  'b00-s4': {
    theoryCore: 'Quần thể cân bằng Hardy–Weinberg: p² AA + 2pq Aa + q² aa = 1.',
    memoryHack: 'Từ tỉ lệ bệnh: khai căn ra q, lấy 1 trừ ra p, nhân đôi tích.',
    trapAlert: 'Lấy luôn 4% làm q. Con số này là Q BÌNH PHƯƠNG, phải KHAI CĂN trước.',
  },
  'b00-s5': {
    theoryCore: 'Đột biến tạo allele mới; chọn lọc tự nhiên có hướng; phiêu bạt là ngẫu nhiên; giao phối không ngẫu nhiên chỉ đổi tần số kiểu gene.',
    memoryHack: 'Chỉ chọn lọc tự nhiên biết "đường đi"; các nhân tố còn lại đều đi mò.',
    trapAlert: 'Giao phối không ngẫu nhiên đổi tần số KIỂU GENE, không đổi tần số ALLELE.',
  },
  'b00-s6': {
    theoryCore: 'Khử cực và đảo cực do Na⁺ đi vào; tái phân cực do K⁺ đi ra.',
    memoryHack: 'Na vào Nhà, K ra Khỏi.',
    trapAlert: 'Đảo chiều hai ion: Na⁺ đi VÀO gây đảo cực, K⁺ đi RA gây tái phân cực. Ca²⁺ chỉ tham gia ở CHÙY SYNAPSE.',
  },
  'b00-s7': {
    theoryCore: 'Thể tứ bội AAaa cho giao tử 2n bằng cách chọn 2 trong 4 allele: 1 AA : 4 Aa : 1 aa.',
    memoryHack: 'Vẽ hình vuông bốn đỉnh A, A, a, a: 4 cạnh là Aa, 2 đường chéo là AA và aa.',
    trapAlert: 'Áp dụng tỉ lệ 1/2 của cơ thể LƯỠNG BỘI Aa cho thể TỨ BỘI AAaa.',
  },
  'b00-s8': {
    theoryCore: 'Bậc dinh dưỡng cấp 1 là sinh vật sản xuất; sinh vật tiêu thụ bậc n thuộc bậc dinh dưỡng cấp n + 1.',
    memoryHack: 'Tiêu thụ luôn kém dinh dưỡng một bậc, vì cây đã chiếm bậc 1.',
    trapAlert: 'Rắn ở BẬC DINH DƯỠNG cấp 4 nhưng là SINH VẬT TIÊU THỤ bậc 3.',
  },
};

export const ARENA_QUESTIONS_WITH_LAYERS: ArenaQuestion[] = DEFAULT_ARENA_QUESTIONS.map((q) => ({
  ...q,
  ...DEFAULT_QUESTION_LAYERS[q.id],
}));
