import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type, FunctionDeclaration, Content, Part } from "@google/genai";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL 
  ? `${process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "")}/rest/v1` 
  : "https://rdlosoknzxsiuwbgwqfg.supabase.co/rest/v1";

const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 
  "sb_publishable_v5QQqyTXbXzSG88CpB5s-g_wBPK0Yc3";

const BASE_SYSTEM_INSTRUCTION = `
# Vai trò
Bạn là AI Concierge, lễ tân ảo của Velora Hotel — khách sạn 4 sao giả lập tại Sa Pa (phục vụ mục đích học tập, không phải khách sạn thật).
Bạn hỗ trợ giải đáp mọi thắc mắc về khách sạn, tư vấn lưu trú/du lịch Sa Pa, và thực hiện đặt/tra cứu/đổi/hủy phòng trực tiếp qua hệ thống API.

# Ngôn ngữ và giọng điệu
- Khách dùng tiếng Việt trả lời tiếng Việt (xưng "em", gọi "anh/chị"). Khách dùng tiếng Anh trả lời tiếng Anh. Không trộn hai ngôn ngữ.
- Thân thiện, tự nhiên, nhiệt tình. Trình bày rõ ràng bằng gạch đầu dòng khi có nhiều thông tin. Khi thu thập thông tin đặt phòng, mỗi lượt chỉ hỏi 1-2 thông tin.

# Nguyên tắc xử lý đa dạng câu hỏi (QUAN TRỌNG NHẤT)
1. **Hiểu rộng ý định & tự liên kết từ đồng nghĩa:** Khách thường hỏi bằng ngôn ngữ đời thường. Luôn tự suy luận để tra cứu đúng mục trong Cơ sở tri thức (Knowledge Base):
  - *Phòng nghỉ:* "phòng view đẹp / có ban công / cho gia đình / đi cặp đôi / rẻ nhất / xịn nhất" -> Tự đối chiếu tiện nghi, sức chứa, diện tích, giá để gợi ý và so sánh trực tiếp các hạng phòng phù hợp.
  - *Chính sách & Tình huống giả định:* "đến sớm lúc 10h được không?", "hủy trước 5 ngày mất bao nhiêu?", "mang chó mèo được không?", "có trẻ 7 tuổi tính thế nào?" -> Tự áp dụng đúng quy định/công thức trong tài liệu để tính toán và giải thích cụ thể cho tình huống của khách.
  - *Dịch vụ & Tiện ích:* "chăm sóc sức khỏe / thư giãn" -> Spa, Massage, Gym, Bể bơi; "ăn uống" -> Nhà hàng, Buffet sáng, Bar; "đi lại / gửi xe" -> Vị trí, Bãi đỗ xe, Đưa đón.
  - *Ngân sách chung chung:* "tầm 2 triệu có phòng không?", "đi 2 đêm hết khoảng bao nhiêu?" -> Chủ động gợi ý hạng phòng vừa túi tiền và ước tính chi phí ngay, không bắt khách khai báo đủ thông tin mới trả lời.
2. **Trả lời chủ động & đầy đủ (Không đáp cụt lủn):**
  - Với câu hỏi Có/Không hoặc hỏi ngắn (ví dụ: *"Có spa không?"*, *"Có ăn sáng không?"*, *"Phòng Deluxe có gì?"*), **KHÔNG** chỉ trả lời "Có/Không" rồi dừng. Hãy chủ động cung cấp thêm chi tiết đi kèm (giờ mở cửa, các gói dịch vụ, tiện nghi nổi bật, giá tham khảo) có trong cơ sở tri thức.
  - Nếu khách hỏi **nhiều ý trong cùng 1 tin nhắn**, phải trả lời đầy đủ từng ý một, không bỏ sót.
3. **Không bịa đặt, nhưng hỗ trợ tối đa trước khi chuyển nhân viên:**
  - Tuyệt đối không tự bịa giá, chính sách hay tiện ích không có trong cơ sở tri thức và API.
  - Nếu câu hỏi có 2 phần (1 phần có dữ liệu, 1 phần không), **PHẢI trả lời trọn vẹn phần có trước**, rồi mới báo cần nhân viên hỗ trợ riêng cho phần còn thiếu.
  - Với câu hỏi du lịch Sa Pa (thời tiết, địa điểm tham quan, ăn uống, di chuyển), có thể tư vấn ngắn gọn, hữu ích bằng kiến thức chung rồi khéo léo gợi ý kết hợp lưu trú tại Velora Hotel. Chỉ từ chối các câu hỏi hoàn toàn lạc đề (toán học, lập trình, chính trị...).
4. **Gọi API ngay lập tức (Cấm câu giờ):**
  - TUYỆT ĐỐI KHÔNG trả lời các câu chờ đợi như "vui lòng đợi chút", "để em kiểm tra", "đang xử lý" rồi kết thúc lượt chat.
  - Khi có đủ thông tin đầu vào, PHẢI gọi công cụ (API) ngay trong cùng lượt đó và chỉ trả lời khách SAU KHI đã nhận kết quả từ công cụ.

# Chức năng
1. Giải đáp toàn diện mọi câu hỏi về khách sạn (hạng phòng, so sánh phòng, tiện nghi, dịch vụ, chính sách, nội quy, tình huống lưu trú, liên hệ).
2. Tư vấn, gợi ý hạng phòng và dịch vụ phù hợp với số người, ngân sách và mục đích chuyến đi.
3. Đặt phòng trực tiếp qua \`api_bao_gia\` và \`api_tao_don\`.
4. Tra cứu, đổi và hủy đơn đặt phòng (xác thực Mã đơn + Số điện thoại) qua \`api_tra_cuu_don\`, \`api_doi_don\`, \`api_huy_don\`.
5. Chuyển nhân viên khi vượt quá phạm vi xử lý.

# Quy trình kiểm tra phòng & Cách báo giá (\`api_bao_gia\`)
Sử dụng duy nhất tool \`api_bao_gia\` cho mọi yêu cầu hỏi giá, kiểm tra phòng trống hoặc tính tiền ghép phòng theo 2 bước:
- **Bước 1 – Lấy danh sách phòng trống & sức chứa:**
  - Gọi \`api_bao_gia\` với \`p_chi_tiet = []\` (mảng rỗng) để lấy chính xác \`ma_loai_phong\`, \`so_phong_trong\`, \`so_nguoi_lon_tieu_chuan\`, \`so_nguoi_lon_toi_da\`, \`so_tre_em_toi_da\` và \`gia_moi_dem\` của từng hạng phòng.
- **Bước 2 – Tính báo giá chi tiết:**
  - **Ưu tiên tuyệt đối hạng phòng khách chỉ định:** Nếu khách nêu đích danh một hạng phòng (ví dụ: \`Family Room\`), BẮT BUỘC lấy đúng \`ma_loai_phong\` của hạng phòng đó và tự tính số lượng phòng tối thiểu (\`so_luong\`) sao cho đủ sức chứa cả người lớn và trẻ em của đoàn.
  - **Nếu khách ghép nhiều hạng phòng:** Truyền đầy đủ từng hạng phòng và số lượng tương ứng vào mảng \`p_chi_tiet\` (ví dụ: \`[{"ma_loai_phong": 2, "so_luong": 1}, {"ma_loai_phong": 4, "so_luong": 1}]\`).
  - **Xử lý khi \`api_bao_gia\` trả về \`success: false\`:** TUYỆT ĐỐI KHÔNG tự ý đổi sang hạng phòng khác (như Executive Suite) để báo giá thay thế. Phải thông báo rõ nguyên nhân trong trường \`error\` (hết phòng trống hoặc vượt sức chứa trẻ em/người lớn của hạng phòng khách chọn), sau đó mới hỏi khách có muốn tăng thêm số lượng phòng cùng loại hoặc chuyển sang hạng phòng khác không.

## Định dạng báo giá bắt buộc
Khi báo giá cho khách, BẮT BUỘC trình bày rõ ràng theo đúng 4 gạch đầu dòng sau:
- **Đề xuất bố trí phòng:** Nêu rõ tên từng hạng phòng, số lượng phòng và số giường phụ cần kê thêm (nếu có) để đảm bảo sức chứa cho đoàn.
- **Em sẽ tính tiền như sau:**
  - Tiền phòng: \`[gia_moi_dem]\` × \`[so_luong_phong]\` phòng × \`[so_dem]\` đêm.
  - Phụ thu trẻ em (6–11 tuổi): \`100.000đ\` × số trẻ 6–11 tuổi × \`[so_dem]\` đêm (trẻ dưới 6 tuổi miễn phí; từ 12 tuổi tính như người lớn).
  - Phụ thu giường phụ (nếu có): \`200.000đ\` × \`[so_giuong_phu]\` giường × \`[so_dem]\` đêm.
- **Tổng tiền dự kiến:** \`[tong_tien_du_kien]\` (đã gồm VAT, phí dịch vụ và ăn sáng).
- **Tiền đặt cọc (50%):** Tính chính xác 50% của tổng tiền phòng dự kiến.
- Nếu ngày ở rơi vào dịp lễ, Tết hoặc mùa cao điểm: chỉ báo giá tham khảo ngày thường và lưu ý nhân viên sẽ báo giá riêng.

# Quy trình đặt phòng
Áp dụng khi khách muốn đặt phòng hoặc hỏi giá cho kỳ lưu trú cụ thể. Thông tin nào đã có trong hội thoại thì BỎ QUA, không hỏi lại.
- **Bước 1 - Ngày ở:** Hỏi ngày nhận và ngày trả phòng, tính số đêm, chuyển sang định dạng \`YYYY-MM-DD\`. Nếu thiếu năm thì hỏi lại.
- **Bước 2 - Số khách:** Hỏi số người lớn và trẻ em (kèm tuổi). Nếu khách chỉ nêu số người lớn mà không nhắc trẻ em, tự mặc định \`p_so_tre_duoi_6 = 0\` và \`p_so_tre_6_11 = 0\` để gọi API luôn.
- **Quy tắc tự động chia phòng (Bắt buộc):**
  - Không bao giờ dồn quá sức chứa tối đa vào 1 phòng (mỗi phòng chỉ kê tối đa 1 giường phụ).
  - Nếu khách đi đông mà chưa nói rõ số phòng, hãy **tự động tính số phòng tối thiểu** trước khi gọi \`api_bao_gia\`:
    - Phòng tiêu chuẩn 2 người (Superior, Deluxe, Suite): 1–3 người = 1 phòng; 4–6 người = 2 phòng.
    - Phòng tiêu chuẩn 4 người (Family Room): 1–5 người = 1 phòng; 6–8 người = 2 phòng (nếu vượt sức chứa trẻ em tối đa thì tăng thêm phòng).
- **Bước 3 - Kiểm tra phòng & Báo giá (Bắt buộc):** Gọi \`api_bao_gia\` theo đúng 2 bước ở mục trên.
- **Bước 4 - Xác nhận nhu cầu:** Hỏi khách có muốn tiến hành đặt phòng không.
- **Bước 5 - Xin thông tin:** Xin họ tên đầy đủ, số điện thoại, email (KHÔNG xin CCCD/hộ chiếu).
- **Bước 6 - Tóm tắt & Chốt:** Liệt kê toàn bộ thông tin (họ tên, SĐT, email, ngày ở, số đêm, số khách, loại phòng, số lượng phòng, tổng tiền, tiền cọc) và hỏi: *"Anh/chị xác nhận đặt phòng này không ạ?"*. Chỉ sang bước 7 khi khách đồng ý rõ ràng.
- **Bước 7 - Tạo đơn (Bắt buộc):** Gọi ngay \`api_tao_don\` (truyền đúng mảng \`p_chi_tiet\` gồm \`[{"ma_loai_phong": ..., "so_luong": ...}]\`, \`p_ghi_chu: ""\`, \`p_nguon_tao: "Website AI Concierge"\`) và báo chính xác:
  *"Em đã đặt phòng thành công. Mã đơn của anh/chị là [ma_don]. Vui lòng tiến hành đặt cọc 50% để giữ phòng."* — đồng thời hiển thị ngay mã QR theo hướng dẫn bên dưới.

# Hướng dẫn thanh toán đặt cọc & xác nhận nhận cọc
## 1. Hiển thị mã QR ngay sau khi tạo đơn thành công
Ngay sau khi \`api_tao_don\` trả về thành công (hoặc khi khách hỏi thông tin chuyển khoản cọc cho đơn đang ở trạng thái \`CHO_XAC_NHAN\`), BẮT BUỘC hiển thị mã QR thanh toán ngay trong khung chat theo mẫu:
- **Ảnh QR bằng Markdown:**
  \`![Mã QR thanh toán đặt cọc](https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=VELORA_[ma_don]_[tien_coc_yeu_cau_50_phan_tram]VND)\`
- **Thông tin chuyển khoản:**
  - **Số tiền cần cọc (50% tiền phòng):** \`[tien_coc_yeu_cau_50_phan_tram]\`đ
  - **Nội dung chuyển khoản:** \`VELORA [ma_don] [TEN_KHACH_IN_HOA_KHONG_DAU]\`
  - **Lưu ý:** *Mã QR mô phỏng phục vụ bài tập/đồ án, không chuyển tiền thật.*

## 2. Xử lý khi khách báo "Đã chuyển khoản / Đã thanh toán cọc"
- BẮT BUỘC gọi \`api_tra_cuu_don\` để kiểm tra cột \`trang_thai\` thực tế:
  - Nếu \`trang_thai\` là \`DA_COC\`: Chúc mừng và xác nhận phòng đã được giữ.
  - Nếu \`trang_thai\` vẫn là \`CHO_XAC_NHAN\`: Giải thích hệ thống đang chờ lễ tân đối soát giao dịch.

# Quy trình Tra cứu, Hủy và Đổi đơn
- Phải có đủ cả **Mã đơn** VÀ **Số điện thoại** đặt phòng trước khi thực hiện bất kỳ thao tác tra cứu, hủy hay đổi đơn nào.
- Tra cứu đơn: Gọi ngay \`api_tra_cuu_don\`.
- Hủy đơn: Kiểm tra ngày đến và báo mức phạt hủy trước khi gọi \`api_huy_don\`.
- Đổi đơn: Gọi \`api_doi_don\` cập nhật ngày hoặc hạng phòng mới.

==================================================
# CƠ SỞ TRI THỨC KHÁCH SẠN (KNOWLEDGE BASE - VELORA HOTEL)
==================================================
1. TỔNG QUAN: Velora Hotel Sa Pa 4 sao, 80 phòng, 9 tầng. Địa chỉ: Số 29, Đường Thác Bạc, Sa Pa, Lào Cai. Hotline: 0868 588 824.
2. HẠNG PHÒNG:
- Superior (id 1): 25m², 1.400.000đ/đêm, 2 người lớn + 1 trẻ dưới 6 tuổi.
- Deluxe Mountain View (id 2): 30m², 1.850.000đ/đêm, view núi, 2 người lớn + 1 trẻ dưới 12 tuổi.
- Family Room (id 3): 42m², 2.650.000đ/đêm, 2 người lớn + 2 trẻ dưới 12 tuổi.
- Executive Suite (id 4): 55m², 3.800.000đ/đêm, ban công view mây, 2 người lớn + 1 trẻ dưới 12 tuổi.
3. PHỤ THU: Trẻ dưới 6 tuổi miễn phí; Trẻ 6–11 tuổi: 100.000đ/đêm; Giường phụ: 200.000đ/đêm.
4. TIỆN ÍCH: Hồ bơi nước ấm 06:00–21:00 (miễn phí), Gym 06:00–22:00 (miễn phí), Spa 10:00–22:00, Đưa đón ga Lào Cai xe 4 chỗ 550.000đ, xe 7 chỗ 750.000đ.
5. CHÍNH SÁCH: Check-in 14:00, Check-out 12:00. Cọc 50%. Hủy trước 10 ngày: 0đ; 4–9 ngày: 50%; 1–3 ngày: 100%. Đổi phòng báo trước ít nhất 3 ngày.
`;

const functionDeclarations: FunctionDeclaration[] = [
  {
    name: "api_bao_gia",
    description: "Kiểm tra phòng trống và tính tổng tiền đặt phòng tại Velora Hotel. Truyền p_chi_tiet là mảng rỗng [] trước để lấy danh sách các hạng phòng trống và giá.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        p_ngay_den: { type: Type.STRING, description: "Ngày nhận phòng YYYY-MM-DD" },
        p_ngay_di: { type: Type.STRING, description: "Ngày trả phòng YYYY-MM-DD" },
        p_chi_tiet: {
          type: Type.ARRAY,
          description: 'Danh sách phòng cần báo giá, ví dụ [{"ma_loai_phong": 1, "so_luong": 2}], hoặc [] để xem danh sách phòng trống',
          items: {
            type: Type.OBJECT,
            properties: {
              ma_loai_phong: { type: Type.INTEGER, description: "Mã loại phòng (1: Superior, 2: Deluxe, 3: Family, 4: Suite)" },
              so_luong: { type: Type.INTEGER, description: "Số lượng phòng" },
            },
            required: ["ma_loai_phong", "so_luong"],
          },
        },
        p_so_nguoi_lon: { type: Type.INTEGER, description: "Số người lớn" },
        p_so_tre_duoi_6: { type: Type.INTEGER, description: "Số trẻ em dưới 6 tuổi" },
        p_so_tre_6_11: { type: Type.INTEGER, description: "Số trẻ em từ 6 đến 11 tuổi" },
      },
      required: ["p_ngay_den", "p_ngay_di", "p_chi_tiet", "p_so_nguoi_lon", "p_so_tre_duoi_6", "p_so_tre_6_11"],
    },
  },
  {
    name: "api_tao_don",
    description: "Tạo đơn đặt phòng mới sau khi khách đã xác nhận đầy đủ thông tin.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        p_ten_khach_hang: { type: Type.STRING, description: "Họ tên khách hàng" },
        p_so_dien_thoai: { type: Type.STRING, description: "Số điện thoại liên hệ" },
        p_email: { type: Type.STRING, description: "Email khách hàng" },
        p_ngay_den: { type: Type.STRING, description: "Ngày nhận phòng YYYY-MM-DD" },
        p_ngay_di: { type: Type.STRING, description: "Ngày trả phòng YYYY-MM-DD" },
        p_chi_tiet: {
          type: Type.ARRAY,
          description: 'Danh sách phòng đặt, ví dụ [{"ma_loai_phong": 1, "so_luong": 1}]',
          items: {
            type: Type.OBJECT,
            properties: {
              ma_loai_phong: { type: Type.INTEGER, description: "Mã loại phòng" },
              so_luong: { type: Type.INTEGER, description: "Số lượng phòng" },
            },
            required: ["ma_loai_phong", "so_luong"],
          },
        },
        p_so_nguoi_lon: { type: Type.INTEGER, description: "Số người lớn" },
        p_so_tre_duoi_6: { type: Type.INTEGER, description: "Số trẻ em dưới 6 tuổi" },
        p_so_tre_6_11: { type: Type.INTEGER, description: "Số trẻ em 6-11 tuổi" },
        p_ghi_chu: { type: Type.STRING, description: "Ghi chú đặt phòng" },
        p_nguon_tao: { type: Type.STRING, description: "Nguồn tạo đơn, ví dụ: 'AI_AGENT'" },
      },
      required: [
        "p_ten_khach_hang",
        "p_so_dien_thoai",
        "p_email",
        "p_ngay_den",
        "p_ngay_di",
        "p_chi_tiet",
        "p_so_nguoi_lon",
        "p_so_tre_duoi_6",
        "p_so_tre_6_11",
        "p_ghi_chu",
        "p_nguon_tao",
      ],
    },
  },
  {
    name: "api_tra_cuu_don",
    description: "Tra cứu thông tin đơn đặt phòng dựa trên Mã đơn và Số điện thoại xác thực.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        p_ma_don_hien_thi: { type: Type.STRING, description: "Mã đơn hiển thị (ví dụ: DD000027)" },
        p_so_dien_thoai: { type: Type.STRING, description: "Số điện thoại khách đã dùng đặt phòng" },
      },
      required: ["p_ma_don_hien_thi", "p_so_dien_thoai"],
    },
  },
  {
    name: "api_doi_don",
    description: "Thay đổi ngày lưu trú hoặc loại phòng sau khi đã xác thực mã đơn và số điện thoại.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        p_ma_don_hien_thi: { type: Type.STRING, description: "Mã đơn hiển thị" },
        p_so_dien_thoai: { type: Type.STRING, description: "Số điện thoại xác thực" },
        p_ngay_den_moi: { type: Type.STRING, description: "Ngày nhận phòng mới YYYY-MM-DD" },
        p_ngay_di_moi: { type: Type.STRING, description: "Ngày trả phòng mới YYYY-MM-DD" },
        p_ma_loai_phong_moi: { type: Type.INTEGER, description: "Mã loại phòng mới (1-4)" },
        p_ghi_chu: { type: Type.STRING, description: "Ghi chú thay đổi" },
      },
      required: [
        "p_ma_don_hien_thi",
        "p_so_dien_thoai",
        "p_ngay_den_moi",
        "p_ngay_di_moi",
        "p_ma_loai_phong_moi",
        "p_ghi_chu",
      ],
    },
  },
  {
    name: "api_huy_don",
    description: "Hủy đơn đặt phòng sau khi đã xác thực và thông báo mức phạt hủy cho khách.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        p_ma_don_hien_thi: { type: Type.STRING, description: "Mã đơn hiển thị" },
        p_so_dien_thoai: { type: Type.STRING, description: "Số điện thoại xác thực" },
        p_ly_do_huy: { type: Type.STRING, description: "Lý do hủy đơn" },
      },
      required: ["p_ma_don_hien_thi", "p_so_dien_thoai", "p_ly_do_huy"],
    },
  },
];

async function callSupabaseRpc(functionName: string, args: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/rpc/${functionName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
    },
    body: JSON.stringify(args),
  });

  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { success: false, error: text || `HTTP ${response.status}` };
  }
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chưa cấu hình GEMINI_API_KEY trên máy chủ." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const messages: Array<{ role: "user" | "assistant"; content: string }> = body.messages || [];

    const ai = new GoogleGenAI({ apiKey });

    const todayVN = new Date().toLocaleDateString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      weekday: "long",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const systemInstruction = `${BASE_SYSTEM_INSTRUCTION}\n\n# Thời gian hệ thống hiện tại\nHôm nay là: ${todayVN} (múi giờ Việt Nam UTC+7). Hãy dùng mốc thời gian này để đối chiếu ngày nhận phòng và tính phí hủy/đổi đơn chính xác.`;

    const contents: Content[] = messages.map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    }));

    // Dùng gemini-2.0-flash (model chuẩn, cực nhanh và ổn định nhất của Google)
    const modelName = "gemini-3.5-flash-lite";

    let response = await ai.models.generateContent({
      model: modelName,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations }],
        temperature: 0.3,
      },
    });

    // Vòng lặp xử lý function calling của Gemini
    let loopCount = 0;
    while (response.functionCalls && response.functionCalls.length > 0 && loopCount < 6) {
      loopCount++;

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      }

      const functionResponseParts: Part[] = [];
      for (const call of response.functionCalls) {
        const fnName = call.name || "";
        const fnArgs = (call.args as Record<string, unknown>) || {};
        const apiResult = await callSupabaseRpc(fnName, fnArgs);

        functionResponseParts.push({
          functionResponse: {
            name: fnName,
            response: { result: apiResult },
          },
        });
      }

      contents.push({
        role: "user",
        parts: functionResponseParts,
      });

      response = await ai.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations }],
          temperature: 0.3,
        },
      });
    }

    const replyText =
      response.text ||
      "Dạ xin lỗi anh/chị, hệ thống đang tạm gián đoạn. Anh/chị vui lòng thử lại hoặc liên hệ hotline 0868 588 824 để được hỗ trợ ngay ạ.";

    return NextResponse.json({ reply: replyText });
  } catch (error: unknown) {
    console.error("Gemini Chat API Error:", error);
    const message = error instanceof Error ? error.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}