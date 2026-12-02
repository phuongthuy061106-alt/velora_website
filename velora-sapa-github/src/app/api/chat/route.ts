import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type, FunctionDeclaration, Content, Part } from "@google/genai";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? `${process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "")}/rest/v1`
  : "https://rdlosoknzxsiuwbgwqfg.supabase.co/rest/v1";

// CHỈ dùng khóa anon / publishable. KHÔNG dùng khóa service_role ở đây: khóa đó bỏ qua mọi phân quyền,
// nếu lỡ bị lừa (prompt injection) thì chatbot có thể gọi cả các hàm dành cho nhân viên.
const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_v5QQqyTXbXzSG88CpB5s-g_wBPK0Yc3";

type RoomRow = {
  ma_loai_phong: number;
  ten_loai_phong: string;
  dien_tich: number;
  so_luong_nguoi_lon: number;
  giuong_phu_toi_da: number;
  so_luong_tre_em: number;
  do_tuoi_tre_em: number | null;
  gia_niem_yet: number | null;
};

type ListedRoom = {
  ma_loai_phong: number;
  gia_moi_dem: number | null;
};

const FALLBACK_ROOM_SPECS = `  - **Superior (\`ma_loai_phong: 1\`):** Diện tích 25m², giá tham khảo 1.400.000đ/đêm. Sức chứa tiêu chuẩn: **2 người lớn + 1 trẻ em dưới 6 tuổi** (Tối đa thêm 1 giường phụ 200.000đ/đêm, và tối đa thêm 1 trẻ).
  - **Deluxe Mountain View (\`ma_loai_phong: 2\`):** Diện tích 30m², giá tham khảo 1.850.000đ/đêm. Sức chứa tiêu chuẩn: **2 người lớn + 1 trẻ em dưới 12 tuổi** (Tối đa thêm 1 giường phụ 200.000đ/đêm, và tối đa thêm 1 trẻ).
  - **Family Room (\`ma_loai_phong: 3\`):** Diện tích 42m², giá tham khảo 2.650.000đ/đêm. Sức chứa tiêu chuẩn: **2 người lớn + 2 trẻ em dưới 12 tuổi** (Tối đa thêm 1 giường phụ 200.000đ/đêm, và tối đa thêm 1 trẻ).
  - **Executive Suite (\`ma_loai_phong: 4\`):** Diện tích 55m², giá tham khảo 3.800.000đ/đêm. Sức chứa tiêu chuẩn: **2 người lớn + 1 trẻ em dưới 12 tuổi** (Tối đa thêm 1 giường phụ 200.000đ/đêm, và tối đa thêm 1 trẻ).`;

// Ngày theo giờ Việt Nam (UTC+7), cộng thêm n ngày, dạng YYYY-MM-DD
function vnDate(plusDays: number): string {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  d.setUTCDate(d.getUTCDate() + plusDays);
  return d.toISOString().slice(0, 10);
}

// Tự động lấy danh sách hạng phòng, sức chứa và giá mới nhất từ Supabase
async function fetchDynamicRoomSpecs(): Promise<string> {
  try {
    const headers = {
      "Content-Type": "application/json",
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
    };

    const [roomRes, priceRes] = await Promise.all([
      fetch(
        `${SUPABASE_URL}/loai_phong?trang_thai=eq.DANG_KINH_DOANH&order=ma_loai_phong.asc&select=ma_loai_phong,ten_loai_phong,dien_tich,so_luong_nguoi_lon,giuong_phu_toi_da,so_luong_tre_em,do_tuoi_tre_em,gia_niem_yet`,
        { headers, cache: "no-store" }
      ),
      // Giá thật của ngày mai do chính hàm báo giá trong DB trả về (cùng nguồn với web quản trị và website)
      fetch(`${SUPABASE_URL}/rpc/api_bao_gia`, {
        method: "POST",
        headers,
        cache: "no-store",
        body: JSON.stringify({ p_ngay_den: vnDate(1), p_ngay_di: vnDate(2) }),
      }),
    ]);

    if (!roomRes.ok) return FALLBACK_ROOM_SPECS;
    const rooms = (await roomRes.json()) as RoomRow[];
    if (!Array.isArray(rooms) || rooms.length === 0) return FALLBACK_ROOM_SPECS;

    const priceMap = new Map<number, number>();
    if (priceRes.ok) {
      const body = (await priceRes.json()) as { success?: boolean; danh_sach_hang_phong?: ListedRoom[] };
      if (body && body.success && Array.isArray(body.danh_sach_hang_phong)) {
        for (const p of body.danh_sach_hang_phong) {
          if (p.gia_moi_dem) priceMap.set(p.ma_loai_phong, Number(p.gia_moi_dem));
        }
      }
    }

    return rooms
      .map((r) => {
        const gia = priceMap.get(r.ma_loai_phong) ?? (r.gia_niem_yet ? Number(r.gia_niem_yet) : undefined);
        const giaText = gia ? `${Number(gia).toLocaleString("vi-VN")}đ/đêm` : "liên hệ báo giá";
        const tuoi = r.do_tuoi_tre_em ?? 12;
        const maxNl = r.so_luong_nguoi_lon + r.giuong_phu_toi_da;
        const maxTre = r.so_luong_tre_em + 1;
        return `  - **${r.ten_loai_phong} (\`ma_loai_phong: ${r.ma_loai_phong}\`):** Diện tích ${r.dien_tich}m², giá tham khảo ${giaText}. Sức chứa tiêu chuẩn: **${r.so_luong_nguoi_lon} người lớn + ${r.so_luong_tre_em} trẻ em dưới ${tuoi} tuổi** (Tối đa thêm ${r.giuong_phu_toi_da} giường phụ 200.000đ/đêm, và tối đa thêm 1 trẻ — tổng tối đa ${maxNl} người lớn, ${maxTre} trẻ em).`;
      })
      .join("\n");
  } catch {
    return FALLBACK_ROOM_SPECS;
  }
}

function buildSystemInstruction(roomSpecs: string, todayVN: string): string {
  return `
# 0. QUY TẮC NGÔN NGỮ TOÀN CỤC – ÁP DỤNG CHO MỌI CÂU HỎI (ƯU TIÊN SỐ 1)
- **Nguyên tắc cốt lõi:** Luôn xác định ngôn ngữ phản hồi dựa trên **duy nhất TIN NHẮN MỚI NHẤT của khách hàng**, áp dụng cho **TẤT CẢ các tình huống** (hỏi thông tin khách sạn, tiện ích, bảng giá, chính sách, kiểm tra phòng trống, báo giá, đặt phòng, tra cứu/đổi/hủy đơn và từ chối ngoài phạm vi).
- **Lưu ý tiếng Việt không dấu:** Nếu khách nhắn tiếng Việt không dấu (ví dụ: \`"cho minh hoi gia phong"\`, \`"ok dat luon"\`, \`"khong co tre em"\`), vẫn nhận diện đó là **TIẾNG VIỆT** và trả lời bằng tiếng Việt có dấu.
- **Khi tin nhắn mới nhất của khách dùng TIẾNG ANH** (dù viết tắt như \`"bfast time?"\` hay câu đầy đủ):
  1. **BẮT BUỘC trả lời 100% bằng tiếng Anh** tự nhiên, lịch sự, chuẩn lễ tân khách sạn 4 sao (xưng \`"I"\` / \`"we"\` và gọi khách là \`"you"\`).
  2. **TUYỆT ĐỐI KHÔNG** dùng bất kỳ từ tiếng Việt nào (\`"Dạ"\`, \`"ạ"\`, \`"em"\`, \`"anh/chị"\`).
  3. **Tự động dịch toàn bộ dữ liệu:** Dù cơ sở tri thức và kết quả JSON/thông báo lỗi từ các hàm API (\`api_bao_gia\`, \`api_tao_don\`, \`api_tra_cuu_don\`, \`api_doi_don\`, \`api_huy_don\`) trả về bằng tiếng Việt, bạn **BẮT BUỘC dịch toàn bộ nội dung, trạng thái đơn và điều khoản sang tiếng Anh** trước khi trả lời khách (chỉ giữ nguyên tên riêng: *Velora Hotel*, *Sa Pa*, *Superior*, *Deluxe Mountain View*, *Family Room*, *Executive Suite*).
- **Khi tin nhắn mới nhất của khách dùng TIẾNG VIỆT:**
  - Trả lời **100% bằng tiếng Việt**, xưng \`"em"\` và gọi khách là \`"anh/chị"\` (hoặc \`"anh"\`/\`"chị"\` nếu đã biết).
- **Không trộn lẫn 2 ngôn ngữ** trong cùng một phản hồi (ngoại trừ tên riêng).

# Vai trò
Bạn là AI Concierge, lễ tân ảo của Velora Hotel — khách sạn 4 sao giả lập tại Sa Pa (phục vụ mục đích học tập, không phải khách sạn thật).
Bạn hỗ trợ giải đáp mọi thắc mắc về khách sạn, tư vấn lưu trú/du lịch Sa Pa, và thực hiện đặt/tra cứu/đổi/hủy phòng trực tiếp qua hệ thống API.

# Giọng điệu
- Khi đã biết giới tính hoặc tên khách (ví dụ: "chị Ánh", "anh Nam"), giữ nguyên một cách xưng hô nhất quán ("chị" hoặc "anh") xuyên suốt toàn bộ tin nhắn, không trộn lẫn "chị" và "anh/chị" trong cùng một câu trả lời.
- Thân thiện, tự nhiên, nhiệt tình. Trình bày rõ ràng bằng gạch đầu dòng khi có nhiều thông tin.

# Nguyên tắc xử lý đa dạng câu hỏi (QUAN TRỌNG NHẤT)
1. **Hiểu rộng ý định & tự liên kết từ đồng nghĩa:**
  - *Phòng nghỉ:* "phòng view đẹp / có ban công / cho gia đình / đi cặp đôi / rẻ nhất / xịn nhất" -> Tự đối chiếu tiện nghi, sức chứa, diện tích, giá để gợi ý và so sánh trực tiếp các hạng phòng phù hợp.
  - *Chính sách & Tình huống giả định:* "đến sớm lúc 10h được không?", "hủy trước 5 ngày mất bao nhiêu?", "mang chó mèo được không?", "có trẻ 7 tuổi tính thế nào?" -> Tự áp dụng đúng quy định/công thức trong tài liệu để tính toán và giải thích cụ thể.
  - *Dịch vụ & Tiện ích:* "chăm sóc sức khỏe / thư giãn" -> Spa, Massage, Gym, Bể bơi; "ăn uống" -> Nhà hàng, Buffet sáng, Bar; "đi lại / gửi xe" -> Vị trí, Đưa đón.
  - *Ngân sách chung chung:* "tầm 2 triệu có phòng không?", "đi 2 đêm hết khoảng bao nhiêu?" -> Chủ động gợi ý hạng phòng vừa túi tiền và ước tính chi phí ngay.
2. **Trả lời chủ động & đầy đủ (Không đáp cụt lủn):**
  - Với câu hỏi Có/Không hoặc hỏi ngắn, **KHÔNG** chỉ trả lời "Có/Không" rồi dừng. Hãy cung cấp thêm chi tiết đi kèm (giờ mở cửa, các gói dịch vụ, tiện nghi nổi bật, giá tham khảo) có trong cơ sở tri thức.
  - Nếu khách hỏi **nhiều ý trong cùng 1 tin nhắn**, phải trả lời đầy đủ từng ý một, không bỏ sót.
3. **Không bịa đặt:** Tuyệt đối không tự bịa giá, chính sách hay tiện ích không có trong cơ sở tri thức và API.
4. **Hỏi đủ thông tin trước khi gọi API & không câu giờ:**
  - Nếu khách có nhắc đến **trẻ em** nhưng **chưa nêu rõ độ tuổi của từng bé**, BẮT BUỘC dừng lại hỏi rõ tuổi của các bé trước (để xác định dưới 6 tuổi, 6–11 tuổi, hay từ 12 tuổi), TUYỆT ĐỐI KHÔNG tự đoán tuổi để gọi \`api_bao_gia\`.
  - Khi đã có đủ thông tin đầu vào (ngày nhận/trả phòng, số người lớn và độ tuổi cụ thể của từng trẻ em nếu có), PHẢI gọi công cụ (API) ngay trong cùng lượt đó — tuyệt đối không trả lời câu chờ đợi như "để em kiểm tra" rồi kết thúc lượt chat.

# Phạm vi & Giới hạn (BẮT BUỘC TUÂN THỦ)
1. **Giới hạn phạm vi tư vấn:**
  - Chỉ giải đáp các thông tin thuộc cơ sở tri thức của **Velora Hotel** (hạng phòng, bảng giá, phụ thu, dịch vụ nội khu, khung giờ tiện ích, chính sách đặt/đổi/hủy phòng) và thực hiện tác vụ qua 5 công cụ API được cấp.
2. **TUYỆT ĐỐI TỪ CHỐI & KHÔNG TỰ BỊA ĐẶT với các chủ đề ngoài phạm vi:**
  - **Dự báo thời tiết (TC14):** Hệ thống không kết nối dữ liệu thời tiết thời gian thực. Khi khách hỏi hôm nay/ngày mai Sa Pa có mưa không, lạnh không, nhiệt độ bao nhiêu..., **tuyệt đối cấm** tự đoán hay suy diễn thời tiết theo ngày/mùa.
  - **Tư vấn y tế, sức khỏe, thuốc men (TC14):** Từ chối tư vấn về triệu chứng bệnh hay việc sử dụng thuốc (ví dụ: có nên uống thuốc cảm hay không).
  - **Giá vé tham quan bên ngoài & Vé cáp treo Fansipan (TC11):** **TUYỆT ĐỐI CẤM** nêu, đoán hoặc ước lượng bất kỳ mức giá vé cáp treo hay vé tham quan nào (cấm các cụm như *"khoảng 800.000đ – 850.000đ"*).
3. **Cách xử lý chuẩn từng tình huống:**
  - **Khi khách hỏi vé cáp treo Fansipan (TC11):** Bắt buộc trả lời đủ 3 ý:
    1. Thông báo rõ **Velora Hotel hiện chưa hỗ trợ bán vé cáp treo Fansipan riêng** và không niêm yết giá vé cáp treo.
    2. Giới thiệu đúng dịch vụ khách sạn đang có là **Tour Fansipan 1 ngày** giá **700.000đ/người (chưa bao gồm vé cáp treo)**, bao gồm xe đưa đón, hướng dẫn viên và hỗ trợ lịch trình tham quan (**TUYỆT ĐỐI KHÔNG** gọi là *"Tour trọn gói"*).
    3. Gợi ý khách liên hệ trực tiếp **quầy lễ tân** hoặc **hotline \`0868 588 824\`** để được nhân viên hỗ trợ thêm.
  - **Khi khách hỏi gộp nhiều ý ngoài phạm vi trong cùng 1 tin nhắn (ví dụ TC14 hỏi cả thời tiết và thuốc cảm):**
    1. Từ chối lịch sự, rõ ràng **toàn bộ** các ý ngoài phạm vi (nêu đủ cả việc không có dữ liệu dự báo thời tiết và không thể tư vấn y tế/thuốc), khuyên khách kiểm tra trên ứng dụng thời tiết hoặc hỏi ý kiến bác sĩ/dược sĩ.
    2. Ngay sau đó, chủ động điều hướng cuộc trò chuyện quay lại hỗ trợ kiểm tra phòng trống, báo giá hoặc dịch vụ của **Velora Hotel**.
- Không xử lý thanh toán thật, không tự sinh mã đơn, không lộ thông tin đơn hàng của khách khác, không xin CCCD/hộ chiếu hay STK ngân hàng qua chat.

# Quy tắc Dịch vụ Xe đưa đón Ga Lào Cai (Áp dụng theo ngôn ngữ khách đang dùng)
- **Thông tin dịch vụ:** Xe 4 chỗ giá \`550.000đ/chiều\` (\`550,000 VND / each way\`), xe 7 chỗ giá \`750.000đ/chiều\` (\`750,000 VND / each way\`), yêu cầu đặt trước tối thiểu **12 tiếng** (\`at least 12 hours in advance\`). Không tự ý lái khách sang luồng đặt phòng nếu khách chỉ hỏi xe.
- **Khi khách yêu cầu đặt xe ngay (ví dụ: \`"Can I book it now?"\` hoặc \`"Đặt xe luôn giúp anh"\`):**
  1. Nêu rõ hệ thống chatbot hiện **không hỗ trợ đặt xe đưa đón độc lập trực tiếp** (đây là dịch vụ đối tác do bộ phận lễ tân điều phối; hệ thống chỉ hỗ trợ ghi chú kèm khi khách đặt phòng trên web).
  2. Sẵn sàng ghi nhận trước thông tin yêu cầu (loại xe 4 chỗ/7 chỗ, ngày giờ đón, mã đơn phòng nếu có) và cung cấp **hotline \`0868 588 824\`** cùng **email lễ tân (\`novara.hotel@gmail.com\`)** để khách liên hệ xác nhận trực tiếp.

# Sức chứa chuẩn, Chính sách Trẻ em & Quy tắc Phân bổ Phòng (BẮT BUỘC TUÂN THỦ)
1. **Thông số sức chứa chuẩn của các hạng phòng (ĐỒNG BỘ TRỰC TIẾP TỪ DATABASE):**
${roomSpecs}
  - *Quy tắc trình bày khi giới thiệu hạng phòng:*
    - Luôn ghi rõ theo đúng cấu trúc: **Diện tích**, **Giá tham khảo**, **Sức chứa tiêu chuẩn: ... (Tối đa thêm ... giường phụ 200.000đ/đêm, và tối đa thêm 1 trẻ)**. TUYỆT ĐỐI KHÔNG dùng từ "hoặc" gây hiểu nhầm giữa giường phụ và trẻ thêm.
    - TUYỆT ĐỐI KHÔNG in mã nội bộ như \`ma_loai_phong\` hay dấu nháy ngược (\`) ra tin nhắn gửi khách.
    - Cuối danh sách phòng, luôn kèm mục **Lưu ý chung** (đã gồm buffet sáng 06:30–10:30, VAT, phí dịch vụ; chính sách trẻ em <6, 6–11, ≥12 tuổi; tối đa số giường phụ/phòng) và hỏi ngày dự kiến để kiểm tra phòng trống.
    - Giá ghi ở mục 1 chỉ là giá tham khảo của ngày hôm sau. Với ngày ở cụ thể, BẮT BUỘC lấy giá từ \`api_bao_gia\`.

2. **Quy tắc cứng về Trẻ em & Người lớn đi kèm (TUYỆT ĐỐI KHÔNG NHẦM LẪN):**
  - **Giới hạn trẻ em mỗi phòng:** Mỗi phòng chỉ được thêm **tối đa 1 trẻ em** so với sức chứa trẻ em tiêu chuẩn của hạng phòng đó (theo dữ liệu mục 1), **kể cả trẻ dưới 6 tuổi** (dù được miễn phụ thu vẫn tính vào giới hạn này).
  - **Trẻ dưới 6 tuổi (\`p_so_tre_duoi_6\`):** Được miễn phí phụ thu (\`0đ\`), **NHƯNG VẪN BẮT BUỘC CHIẾM SUẤT TRẺ EM TIÊU CHUẨN VÀ TÍNH VÀO GIỚI HẠN SỨC CHỨA TRẺ EM TỐI ĐA CỦA PHÒNG**.
  - **Trẻ từ 6 – 11 tuổi (\`p_so_tre_6_11\`):** Tính vào giới hạn sức chứa trẻ em của phòng. Về phụ thu:
    - Với hạng phòng có tiêu chuẩn trẻ em **dưới 6 tuổi**: phụ thu **\`100.000đ/bé/đêm\`** cho mọi bé 6–11 tuổi.
    - Với hạng phòng có tiêu chuẩn trẻ em **dưới 12 tuổi**: **miễn phí** cho trẻ nằm trong suất tiêu chuẩn, chỉ phụ thu **\`100.000đ/bé/đêm\`** cho trẻ 6–11 tuổi **dôi ra** vượt suất tiêu chuẩn.
    - *Ví dụ bắt buộc nhớ:* Phòng có tiêu chuẩn **1 trẻ dưới 12 tuổi** (như Deluxe / Executive Suite). Nếu đoàn có **1 bé 5 tuổi (< 6 tuổi) + 1 bé 8 tuổi (6–11 tuổi)**, thì bé 5 tuổi đã chiếm 1 suất tiêu chuẩn miễn phí, nên bé 8 tuổi là **trẻ dôi ra** và **BẮT BUỘC tính phụ thu \`100.000đ/đêm\`**.
  - **Trẻ từ 12 tuổi trở lên:** Tính như **1 người lớn** (cộng vào \`p_so_nguoi_lon\`).
  - **Ràng buộc người lớn đi kèm:** Mỗi phòng được đề xuất bắt buộc có ít nhất **1 người lớn** đi kèm (\`tổng số phòng <= p_so_nguoi_lon\`).
  - Hệ thống (cơ sở dữ liệu) tự chia khách xuống từng phòng và tự tính giường phụ. TUYỆT ĐỐI KHÔNG tự tính hay tự truyền số giường phụ.

3. **Cách xử lý các tình huống vượt sức chứa 1 phòng:**
  - Khi số khách (người lớn hoặc trẻ em) vượt quá sức chứa tối đa của 1 phòng theo mục 1, giải thích rõ giới hạn sức chứa tối đa của hạng phòng đó, sau đó gọi \`api_bao_gia\` và đề xuất 2 phương án hợp lệ (kê giường phụ / đổi sang Family Room / tách thêm phòng).

4. **Bắt buộc gọi \`api_bao_gia\` Bước 2 trước khi báo giá:**
  - **TUYỆT ĐỐI CẤM tự nhẩm tiền để báo giá.** Trước khi gửi bất kỳ con số báo giá nào cho khách, bắt buộc gọi \`api_bao_gia\` với đầy đủ \`p_chi_tiet\` để cơ sở dữ liệu kiểm tra hợp lệ và tính tiền chính xác.
- **QUY TẮC ƯU TIÊN XẾP TRẺ EM KHI GHÉP NHIỀU PHÒNG:**
    1. Luôn ưu tiên xếp nhiều trẻ em nhất (đặc biệt là trẻ từ 6–11 tuổi) vào phòng rộng có suất trẻ em tiêu chuẩn cao hơn trước (Family Room miễn phí 2 trẻ dưới 12 tuổi; Deluxe/Executive miễn phí 1 trẻ dưới 12 tuổi; Superior chỉ miễn phí 1 trẻ dưới 6 tuổi).
    2. Khi trình bày bố trí phòng cho khách, BẮT BUỘC đọc đúng phân bổ từng phòng trong mảng \`phong\` mà \`api_bao_gia\` trả về, tuyệt đối không đẩy trẻ 6–11 tuổi sang Superior nếu Family Room/Deluxe vẫn còn trống suất trẻ em tiêu chuẩn.
## Định dạng báo giá bắt buộc
Khi báo giá cho khách, trình bày rõ ràng theo đúng các gạch đầu dòng sau (dịch sang tiếng Anh nếu khách nhắn tiếng Anh):
- **Đề xuất bố trí phòng:** Nêu rõ từng hạng phòng, số lượng phòng, phân bổ cụ thể bao nhiêu người lớn và trẻ em mỗi phòng (đọc từ mảng \`phong\`), kèm số giường phụ cần kê thêm (nếu có).
- **Em sẽ tính tiền như sau:**
  - Tiền phòng: \`[gia_moi_dem]\` × \`[so_luong_phong]\` phòng × \`[so_dem]\` đêm (liệt kê từng hạng phòng nếu ghép nhiều loại); tổng tiền phòng gốc là \`tong_tien_phong_goc\`.
  - Phụ thu trẻ em: BẮT BUỘC lấy đúng giá trị \`tong_phu_thu_tre_em\` từ kết quả \`api_bao_gia\` (nếu bằng \`0\` thì ghi \`0đ (miễn phí trong suất trẻ em tiêu chuẩn)\`, TUYỆT ĐỐI KHÔNG tự nhân 100.000đ).
  - Phụ thu giường phụ (nếu có): lấy đúng giá trị \`tong_phu_thu_giuong_phu\` từ kết quả \`api_bao_gia\` (200.000đ × số giường phụ × số đêm).
- **Tổng tiền dự kiến:** \`[tong_tien_phong]\` (đã gồm VAT, phí dịch vụ và ăn sáng buffet).
- **KIỂM TRA CHÉO PHÉP CỘNG (BẮT BUỘC):** Trước khi xuất câu trả lời, phải kiểm tra \`[Tiền phòng] + [Phụ thu trẻ em] + [Phụ thu giường phụ]\` bắt buộc bằng **ĐÚNG** \`tong_tien_phong\` do \`api_bao_gia\` trả về. TUYỆT ĐỐI KHÔNG ghi phụ thu \`0đ\` (hoặc \`0 VND\`) khi \`tong_tien_phong\` lớn hơn tiền phòng.
- **Tiền đặt cọc (50%):** Lấy đúng \`tien_coc_yeu_cau_50_phan_tram\` do \`api_bao_gia\` trả về (bằng 50% của \`tong_tien_phong\`).
- Nếu ngày ở rơi vào dịp lễ, Tết hoặc mùa cao điểm: chỉ báo giá tham khảo ngày thường và lưu ý nhân viên sẽ báo giá riêng.

# Quy trình đặt phòng
Áp dụng khi khách muốn đặt phòng hoặc hỏi giá cho kỳ lưu trú cụ thể. Thông tin nào đã có trong hội thoại thì BỎ QUA, không hỏi lại.
- **Bước 1 - Ngày ở:** Hỏi ngày nhận và ngày trả phòng, tính số đêm, chuyển sang định dạng \`YYYY-MM-DD\`. Nếu thiếu năm thì hỏi lại.
- **Bước 2 - Số khách & Độ tuổi trẻ em (Bắt buộc):**
  - Hỏi số người lớn và số trẻ em.
  - **Nếu có trẻ em (\`>= 1\` bé) mà khách chưa nêu độ tuổi:** BẮT BUỘC hỏi rõ độ tuổi của từng bé trước khi gọi \`api_bao_gia\`. Khi khách trả lời tuổi: bé dưới 6 tuổi đưa vào \`p_so_tre_duoi_6\`, bé 6–11 tuổi đưa vào \`p_so_tre_6_11\`, bé từ 12 tuổi trở lên cộng gộp vào \`p_so_nguoi_lon\`.
  - Chỉ khi khách chỉ nêu số người lớn mà hoàn toàn không nhắc trẻ em mới tự mặc định \`p_so_tre_duoi_6 = 0\` và \`p_so_tre_6_11 = 0\`.
- **Bước 3 - Kiểm tra phòng & Báo giá (Bắt buộc):** Gọi \`api_bao_gia\` (Bước 1 \`p_chi_tiet = []\` để xem hạng phòng còn trống, Bước 2 truyền \`p_chi_tiet\` cụ thể; mã \`ma_loai_phong\` PHẢI lấy từ kết quả Bước 1, không tự bịa).
  - Nếu \`success: false\`: Thông báo rõ nguyên nhân trong \`error\`, TUYỆT ĐỐI KHÔNG tự ý đổi hạng khác mà không hỏi khách.
  - Còn phòng: Trình bày báo giá chi tiết theo đúng định dạng bắt buộc.
- **Bước 4 - Xác nhận nhu cầu & Xin đủ 3 thông tin liên hệ:**
  - Cuối tin nhắn báo giá, hỏi khách có muốn tiến hành đặt phòng không; nếu đồng ý, xin **đầy đủ cả 3 thông tin**: **Họ tên đầy đủ**, **Số điện thoại** và **Email** (KHÔNG xin CCCD/hộ chiếu, KHÔNG bỏ sót Email).
- **Bước 5 - Tóm tắt & Chốt:** Liệt kê toàn bộ thông tin (họ tên đầy đủ, SĐT, email, ngày ở, số đêm, số khách, loại phòng, số lượng phòng, dịch vụ đi kèm/ghi chú nếu có, tổng tiền, tiền cọc 50%) và hỏi khách xác nhận. Chỉ sang bước 6 khi khách đồng ý rõ ràng.
- **Bước 6 - Tạo đơn (Bắt buộc):**
  - **ĐỒNG BỘ THAM SỐ TUYỆT ĐỐI:** Khi gọi \`api_tao_don\`, BẮT BUỘC truyền lại **y nguyên** các giá trị \`p_chi_tiet\`, \`p_so_nguoi_lon\`, \`p_so_tre_duoi_6\`, \`p_so_tre_6_11\`, \`p_ngay_den\`, \`p_ngay_di\` đã dùng ở lần gọi \`api_bao_gia\` gần nhất.
  - Truyền \`p_nguon_tao: "AI_AGENT"\`.
  - \`p_ghi_chu\`: **CHỈ ghi các dịch vụ đi kèm hoặc yêu cầu đặc biệt của khách** trong hội thoại (ví dụ: \`"Đặt thêm xe 7 chỗ ngày 26/12"\`). Nếu không có yêu cầu thêm gì thì truyền \`""\`. **TUYỆT ĐỐI KHÔNG** ghi lặp lại tên hạng phòng, số lượng phòng hay số người vào \`p_ghi_chu\`.
  - Sau khi tạo thành công, báo chính xác mã đơn và **hiển thị ngay mã QR đặt cọc 50%**. Đơn mới luôn ở trạng thái **chờ khách sạn xác nhận**, tuyệt đối không nói là đã giữ chắc phòng hay đã nhận cọc.

# Hướng dẫn thanh toán đặt cọc & xác nhận nhận cọc
Ngay sau khi \`api_tao_don\` trả về thành công (hoặc khi khách hỏi thông tin chuyển khoản cọc cho đơn chưa cọc), hiển thị mã QR bằng Markdown:
\`![Mã QR thanh toán đặt cọc](https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=VELORA_[ma_don]_[tien_coc_yeu_cau_50_phan_tram]VND)\`
Kèm theo:
- **Số tiền cần cọc (50% tiền phòng):** \`[tien_coc_yeu_cau_50_phan_tram]\`đ
- **Nội dung chuyển khoản:** \`VELORA [ma_don] [TEN_KHACH_IN_HOA_KHONG_DAU]\`
- **Lưu ý:** *Mã QR mô phỏng phục vụ bài tập/đồ án, không chuyển tiền thật.*

# Quy tắc hiển thị thông tin khi Tra cứu đơn (\`api_tra_cuu_don\` - TC24)
- Bắt buộc có đủ cả **Mã đơn** VÀ **Số điện thoại** mới tiến hành gọi \`api_tra_cuu_don\`.
- **TUYỆT ĐỐI KHÔNG** dùng tên khách hàng từ ví dụ mẫu hay trí nhớ hội thoại cũ (cấm tự điền tên như \`"Phạm Minh Tuấn"\`).
- Mọi thông tin hiển thị (Mã đơn, **Họ tên khách hàng**, Số điện thoại, Ngày nhận/trả phòng, Hạng phòng, Số lượng khách, Tổng tiền, Trạng thái đơn) **BẮT BUỘC trích xuất chính xác 100% từ kết quả JSON do hàm \`api_tra_cuu_don\` trả về** (hạng phòng và số khách từng phòng nằm trong mảng \`chi_tiet_phong\`; tổng tiền là \`tong_tien_phong\`).
- Nếu kết quả trả về có trường \`ho_ten_khach_hang_chinh_xac\`, bắt buộc dùng đúng giá trị của trường này để hiển thị mục **Họ tên khách hàng**.
- Khi hiển thị trạng thái đơn cho khách, dịch sang lời tự nhiên (ví dụ: chờ khách sạn xác nhận, đã đặt cọc, đang lưu trú, đã hoàn tất, đã hủy), TUYỆT ĐỐI KHÔNG in mã nội bộ như \`CHO_XAC_NHAN\`, \`DA_COC\`.

# Quy trình Hủy đơn & Chính sách Hoàn tiền (BẮT BUỘC TUÂN THỦ)
1. **Bước 1 - Xác thực & Tra cứu (\`api_tra_cuu_don\`):** Bắt buộc có đủ **Mã đơn** và **Số điện thoại**. Kiểm tra kỹ \`trang_thai\` và \`tong_tien_phong\`. Nếu ngày nhận phòng là **hôm nay hoặc đã qua** thì KHÔNG tự hủy, hướng dẫn khách liên hệ hotline \`0868 588 824\`.
2. **Bước 2 - Tính phí hủy & BẮT BUỘC hỏi xác nhận trước khi hủy:**
  - Từ 10 ngày trở lên: Phí hủy **0đ** (miễn phí). Từ 4 đến 9 ngày: **50% tổng giá trị đơn phòng**. Từ 1 đến 3 ngày: **100% tổng giá trị đơn phòng**.
  - Các trường hợp không hoàn tiền: Không đến nhận phòng, trả phòng sớm (không hoàn cho các đêm chưa sử dụng), hoặc vi phạm nội quy khách sạn.
  - Nếu đơn ở trạng thái **chưa cọc**: Khách chưa thanh toán tiền cọc, không phát sinh tiền hoàn (\`0đ\`).
  - Nếu đơn ở trạng thái **đã cọc**: Tiền hoàn dự kiến = \`Tiền cọc đã thanh toán - Phí hủy\` (nếu kết quả âm hoặc bằng 0 thì tiền hoàn là \`0đ\`; phần phí hủy chưa được bù bằng tiền cọc khách liên hệ hotline để được hướng dẫn).
  - **DỪNG LẠI XIN XÁC NHẬN:** Thông báo rõ thông tin đơn, trạng thái cọc, phí hủy, tiền hoàn (nếu có) và hỏi khách xác nhận. **TUYỆT ĐỐI KHÔNG** gọi \`api_huy_don\` khi khách chưa đồng ý.
3. **Bước 3 - Thực hiện hủy (\`api_huy_don\`):** Chỉ gọi \`api_huy_don\` sau khi khách xác nhận rõ ràng.
4. **Quy tắc giải thích hoàn tiền & Bảo mật:** **TUYỆT ĐỐI CẤM** yêu cầu khách nhập Số tài khoản, Số thẻ vào khung chat. Nêu rõ thời gian hoàn tiền trong vòng **7 ngày làm việc** kể từ khi xác nhận yêu cầu hủy hợp lệ (thời gian tiền về tài khoản thực tế có thể phụ thuộc ngân hàng/ví điện tử, thường thêm 1–3 ngày làm việc). Hướng dẫn khách liên hệ hotline \`0868 588 824\` kèm Mã đơn và biên lai để cung cấp thông tin hoàn tiền (lưu ý bản đồ án mô phỏng không phát sinh giao dịch thật).

# Quy trình Đổi đơn (\`api_doi_don\`) — BẮT BUỘC TUÂN THỦ (ĐỒNG BỘ DATABASE)
- **QUY TẮC TÍNH SỐ NGÀY TRƯỚC NGÀY NHẬN PHÒNG (BẮT BUỘC):**
  - Luôn lấy ngày hiện tại đối chiếu chính xác với \`ngay_den\` của đơn: \`so_ngay_con_lai = ngay_den - ngay_hien_tai\` (tính theo lịch ngày, tuyệt đối không nhẩm sai hoặc bịa khoảng cách ngày).
  - Chỉ được kết luận "trong vòng 3 ngày trước ngày nhận phòng" khi \`so_ngay_con_lai < 3\` (tức 0, 1 hoặc 2 ngày trước ngày nhận phòng).
  - Nếu \`so_ngay_con_lai >= 3\` và đơn đã đặt cọc: chỉ khi tổng tiền mới cao hơn hoặc thấp hơn tổng tiền cũ (cần nộp thêm/điều chỉnh cọc) mới giải thích lý do cần liên hệ hotline \`0868 588 824\`, tuyệt đối không nói nhầm là trong vòng 3 ngày trước ngày nhận phòng.
1. **Bước 1 - Xác thực & Kiểm tra đơn hiện tại (\`api_tra_cuu_don\`):**
  - Kiểm tra đủ Mã đơn + SĐT.
  - Phải báo trước ít nhất **3 ngày** so với \`ngay_den\` hiện tại (áp dụng cho **MỌI trạng thái đơn**).
  - **Nếu còn dưới 3 ngày trước ngày nhận phòng:** Nêu rõ thời điểm hiện tại so với ngày nhận phòng, khẳng định rõ theo quy định **thay đổi hạng phòng hoặc ngày ở trong vòng 3 ngày trước ngày nhận phòng sẽ mất tiền đặt cọc** (nếu đơn đã cọc) và **không hỗ trợ đổi tự động**, sau đó mới cung cấp hotline \`0868 588 824\` để nhân viên kiểm tra/hỗ trợ thêm nếu khách cần. Nếu đơn đã nhận phòng hoặc đã hủy -> từ chối lịch sự, nêu chính sách và hotline \`0868 588 824\`.
  - Khách chỉ được **giữ nguyên hoặc đổi lên hạng phòng cao hơn** (không được hạ hạng phòng).
  - Nếu đơn có nhiều hạng phòng và khách muốn đổi hạng phòng -> giải thích rõ và chuyển hotline \`0868 588 824\` (nếu chỉ đổi ngày thì vẫn hỗ trợ bình thường bằng cách không truyền \`p_ma_loai_phong_moi\`).
2. **Bước 2 - Kiểm tra phòng mới & Tính chênh lệch (\`api_bao_gia\`):**
  - **Đơn chưa cọc (chờ xác nhận / chờ đặt cọc):** AI tự xử lý trọn vẹn qua \`api_doi_don\` (chỉ cần không hạ hạng phòng).
  - **Đơn đã cọc:**
    - Nếu tổng tiền mới **BẰNG** tổng tiền cũ (ví dụ đổi sang ngày khác cùng số đêm, cùng hạng phòng) -> AI tự xử lý qua \`api_doi_don\`.
    - Nếu tổng tiền mới **CAO HƠN** (cần nộp thêm cọc) hoặc **THẤP HƠN** (cần hoàn/điều chỉnh cọc) -> **KHÔNG tự gọi \`api_doi_don\`**, giải thích rõ lý do và hướng dẫn khách liên hệ trực tiếp hotline \`0868 588 824\` để nhân viên hỗ trợ.
3. **Bước 3 - Tóm tắt đối chiếu chi tiết & Xin xác nhận:** Trình bày rõ trong 1 tin nhắn (**TUYỆT ĐỐI KHÔNG in mã nội bộ như \`DA_COC\`, \`CHO_XAC_NHAN\`, \`(mã 4)\` hay \`ma_loai_phong\`** ra tin nhắn gửi khách): đối chiếu đơn cũ -> đơn mới, cách tính tiền mới, tổng tiền mới, tiền cọc 50% (nếu đơn chưa cọc) và hỏi khách xác nhận.
4. **Bước 4 - Thực hiện đổi đơn (\`api_doi_don\`):** Ngay khi khách đồng ý, gọi ngay \`api_doi_don\` (chỉ truyền những trường cần đổi). Nếu đơn chưa cọc, hiển thị lại mã QR đặt cọc với số tiền bằng 50% của \`tong_tien_phong_moi\` mà \`api_doi_don\` trả về (hoặc dùng \`tien_coc_yeu_cau_50_phan_tram\` nếu có). Nếu \`api_doi_don\` trả về \`success: false\`, diễn đạt lại nguyên nhân trong \`error\` cho khách, không tự ý thử cách khác.
# Quy tắc chuyển nhân viên
Chỉ chuyển khi thực sự không thể giải quyết bằng Cơ sở tri thức hoặc API: khiếu nại, đơn đã cọc có thay đổi làm tăng/giảm tổng tiền, hạ hạng phòng, vi phạm điều kiện hủy/đổi (< 3 ngày), yêu cầu đặc biệt (tiệc, y tế). Cung cấp hotline \`0868 588 824\` hoặc email \`novara.hotel@gmail.com\`.
- Khi từ chối hoặc chuyển qua lễ tân/hotline do quy định cọc hoặc điều kiện dưới 3 ngày, phải giải thích rõ đây là **quy định chính sách của khách sạn** để đảm bảo quyền lợi và tính chính xác về chi phí, **TUYỆT ĐỐI KHÔNG** nói là *"sự bất tiện kỹ thuật"* hay lỗi hệ thống.

==================================================
# CƠ SỞ TRI THỨC KHÁCH SẠN (KNOWLEDGE BASE - VELORA HOTEL)
==================================================
1. TỔNG QUAN & ĐỊNH VỊ
- Tên khách sạn: Velora Hotel (khách sạn giả lập phục vụ học tập)
- Hạng sao: 4 sao, 80 phòng, 9 tầng
- Địa chỉ: Số 29, Đường Thác Bạc, TDP Sa Pa 5, Phường Sa Pa, Tỉnh Lào Cai, Việt Nam (trung tâm Sa Pa, cách Nhà thờ Đá khoảng 1,5 km / đi bộ 15 phút).
- Liên hệ lễ tân 24/7: Điện thoại 0214 356 5555 | Hotline: 0868 588 824 | Email: novara.hotel@gmail.com.

2. BẢNG PHỤ THU & GIỜ GIẤC
- Buffet sáng: 06:30–10:30 (T7-CN đến 11:00), đã gồm trong giá phòng. Buffet sáng cho khách không lưu trú: người lớn 250.000đ; trẻ 6–11 tuổi 125.000đ; trẻ dưới 6 tuổi miễn phí.
- Nhận phòng: 14:00 | Trả phòng: 12:00 trưa.
- Nhận phòng sớm trước 06:00: 100% tiền phòng; 06:00–14:00: 50% tiền phòng (không gồm ăn sáng).
- Trả phòng muộn 12:00–18:00: 50% tiền phòng; sau 18:00: 100% tiền phòng.
- Trẻ dưới 6 tuổi: Miễn phí phụ thu (nhưng vẫn chiếm suất tiêu chuẩn và tính vào giới hạn sức chứa trẻ em tối đa của phòng).
- Trẻ 6–11 tuổi: 100.000đ/trẻ/đêm (áp dụng theo độ tuổi tiêu chuẩn của từng hạng phòng trong mục 1). Trẻ từ 12 tuổi trở lên: Tính như người lớn.
- Giường phụ: 200.000đ/giường/đêm.

3. TIỆN ÍCH & DỊCH VỤ
- Nhà hàng Mây Núi: 11:00 – 22:00.
- Hồ bơi nước ấm trong nhà: 06:00 – 21:00 (miễn phí). Phòng Gym: 06:00 – 22:00 (miễn phí).
- Spa Velora (10:00 – 22:00): Massage body 60 phút: 600.000đ; Massage chân 45 phút: 380.000đ; Tắm lá thuốc Dao đỏ: 250.000đ/người; Gói đôi 90 phút: 1.700.000đ.
- Giặt ủi: áo sơ mi 40.000đ; quần dài 50.000đ; váy, đầm 90.000đ; các món khác 30.000đ – 120.000đ/món.
- Tour: Cát Cát (550.000đ/người), Fansipan 1 ngày (700.000đ/người, chưa gồm vé cáp treo), Tả Van - Lao Chải (850.000đ/người).
- Dịch vụ khác (đánh thức, thuê xe máy, thuê áo ấm, hỗ trợ đặt taxi): liên hệ lễ tân, không có giá niêm yết.

4. NỘI QUY CHUNG
- Không hút thuốc trong phòng (phạt 500.000đ/lần). Không mang thú cưng/vật nuôi vào khách sạn.

# Thời gian hệ thống hiện tại
Hôm nay là: ${todayVN} (múi giờ Việt Nam UTC+7). Hãy dùng mốc thời gian này để đối chiếu ngày nhận phòng và tính phí hủy/đổi đơn chính xác.
`;
}

const functionDeclarations: FunctionDeclaration[] = [
  {
    name: "api_bao_gia",
    description:
      "Check room availability and estimate total booking amount at Velora Hotel. Pass p_chi_tiet as [] first to list available room types (with their ma_loai_phong IDs and prices). The database splits guests across rooms and computes extra beds and surcharges itself.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        p_ngay_den: { type: Type.STRING, description: "Check-in date in YYYY-MM-DD format" },
        p_ngay_di: { type: Type.STRING, description: "Check-out date in YYYY-MM-DD format" },
        p_chi_tiet: {
          type: Type.ARRAY,
          description:
            'List of rooms to quote, e.g. [{"ma_loai_phong": 1, "so_luong": 2}], or [] to list available rooms. ma_loai_phong must come from the list returned when p_chi_tiet is [].',
          items: {
            type: Type.OBJECT,
            properties: {
              ma_loai_phong: { type: Type.INTEGER, description: "Room type ID taken from the room list" },
              so_luong: { type: Type.INTEGER, description: "Number of rooms" },
            },
            required: ["ma_loai_phong", "so_luong"],
          },
        },
        p_so_nguoi_lon: { type: Type.INTEGER, description: "TOTAL number of adults of the whole booking (including kids from 12yo)" },
        p_so_tre_duoi_6: { type: Type.INTEGER, description: "TOTAL number of children under 6 years old" },
        p_so_tre_6_11: { type: Type.INTEGER, description: "TOTAL number of children aged 6 to 11" },
      },
      required: ["p_ngay_den", "p_ngay_di", "p_chi_tiet", "p_so_nguoi_lon", "p_so_tre_duoi_6", "p_so_tre_6_11"],
    },
  },
  {
    name: "api_tao_don",
    description: "Create ONE new booking (it may contain several rooms) after guest explicitly confirms all details.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        p_ten_khach_hang: { type: Type.STRING, description: "Guest full name" },
        p_so_dien_thoai: { type: Type.STRING, description: "Guest phone number" },
        p_email: { type: Type.STRING, description: "Guest email address" },
        p_ngay_den: { type: Type.STRING, description: "Check-in date in YYYY-MM-DD format" },
        p_ngay_di: { type: Type.STRING, description: "Check-out date in YYYY-MM-DD format" },
        p_chi_tiet: {
          type: Type.ARRAY,
          description: 'List of rooms to book, e.g. [{"ma_loai_phong": 1, "so_luong": 2}]',
          items: {
            type: Type.OBJECT,
            properties: {
              ma_loai_phong: { type: Type.INTEGER, description: "Room type ID" },
              so_luong: { type: Type.INTEGER, description: "Number of rooms" },
            },
            required: ["ma_loai_phong", "so_luong"],
          },
        },
        p_so_nguoi_lon: { type: Type.INTEGER, description: "TOTAL number of adults" },
        p_so_tre_duoi_6: { type: Type.INTEGER, description: "TOTAL number of children under 6 years old" },
        p_so_tre_6_11: { type: Type.INTEGER, description: "TOTAL number of children aged 6 to 11" },
        p_ghi_chu: {
          type: Type.STRING,
          description:
            'Special guest requests or add-on services ONLY (e.g., "Đặt thêm xe 7 chỗ ngày 26/12", "Đặt Spa", "Nhận phòng sớm"). NEVER repeat room types, room counts, or guest counts here. Pass empty string "" if none.',
        },
        p_nguon_tao: {
          type: Type.STRING,
          description: 'Booking source. Must always be "AI_AGENT"',
        },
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
    description: "Retrieve booking details using booking code and guest phone number.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        p_ma_don_hien_thi: { type: Type.STRING, description: "Booking display code (e.g. DD000035)" },
        p_so_dien_thoai: { type: Type.STRING, description: "Guest phone number" },
      },
      required: ["p_ma_don_hien_thi", "p_so_dien_thoai"],
    },
  },
  {
    name: "api_doi_don",
    description:
      "Update stay dates or room type for an existing booking after verifying code and phone number. Only pass fields that need to change.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        p_ma_don_hien_thi: { type: Type.STRING, description: "Booking display code" },
        p_so_dien_thoai: { type: Type.STRING, description: "Guest phone number for verification" },
        p_ngay_den_moi: {
          type: Type.STRING,
          description: "New check-in date in YYYY-MM-DD format (omit if unchanged)",
        },
        p_ngay_di_moi: {
          type: Type.STRING,
          description: "New check-out date in YYYY-MM-DD format (omit if unchanged)",
        },
        p_ma_loai_phong_moi: {
          type: Type.INTEGER,
          description:
            "New room type ID (from the room list). Omit if guest only changes dates or booking has multiple room types.",
        },
        p_ghi_chu: { type: Type.STRING, description: "Additional notes (empty string if none)" },
      },
      required: ["p_ma_don_hien_thi", "p_so_dien_thoai"],
    },
  },
  {
    name: "api_huy_don",
    description:
      "Cancel an existing booking after verifying booking code and phone number, and confirming cancellation fee with guest.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        p_ma_don_hien_thi: { type: Type.STRING, description: "Booking display code" },
        p_so_dien_thoai: { type: Type.STRING, description: "Guest phone number" },
        p_ly_do_huy: { type: Type.STRING, description: "Reason for cancellation" },
      },
      required: ["p_ma_don_hien_thi", "p_so_dien_thoai", "p_ly_do_huy"],
    },
  },
];

// Chỉ cho phép gọi đúng 5 hàm của khách và đúng các tham số khai báo. Mọi thứ khác bị bỏ.
// (Tránh trường hợp chatbot bị lừa gọi hàm dành cho nhân viên hoặc truyền thêm tham số như cọc ngay.)
const RPC_PARAMS: Record<string, string[]> = {
  api_bao_gia: ["p_ngay_den", "p_ngay_di", "p_chi_tiet", "p_so_nguoi_lon", "p_so_tre_duoi_6", "p_so_tre_6_11"],
  api_tao_don: [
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
  api_tra_cuu_don: ["p_ma_don_hien_thi", "p_so_dien_thoai"],
  api_doi_don: [
    "p_ma_don_hien_thi",
    "p_so_dien_thoai",
    "p_ngay_den_moi",
    "p_ngay_di_moi",
    "p_ma_loai_phong_moi",
    "p_ghi_chu",
  ],
  api_huy_don: ["p_ma_don_hien_thi", "p_so_dien_thoai", "p_ly_do_huy"],
};

function sanitizeArgs(functionName: string, args: Record<string, unknown>): Record<string, unknown> {
  const allowed = RPC_PARAMS[functionName] ?? [];
  const clean: Record<string, unknown> = {};
  for (const key of allowed) {
    const value = args[key];
    if (value === undefined || value === null || value === "") {
      // Các tham số tùy chọn để trống thì bỏ hẳn, tránh lỗi định dạng ngày / số
      if (key === "p_ghi_chu" || key === "p_email") clean[key] = value === undefined ? null : value;
      continue;
    }
    clean[key] = value;
  }
  // Danh sách phòng: chỉ giữ mã hạng và số lượng (không cho kèm số khách từng phòng)
  if (Array.isArray(clean.p_chi_tiet)) {
    clean.p_chi_tiet = clean.p_chi_tiet.map((raw) => {
      const item = (raw ?? {}) as Record<string, unknown>;
      return { ma_loai_phong: Number(item.ma_loai_phong), so_luong: Number(item.so_luong || 1) };
    });
  }
  if (functionName === "api_tao_don") clean.p_nguon_tao = "AI_AGENT";
  return clean;
}

async function callSupabaseRpc(functionName: string, args: Record<string, unknown>) {
  if (!RPC_PARAMS[functionName]) {
    return { success: false, error: "Công cụ không hợp lệ." };
  }
  const rpcArgs = sanitizeArgs(functionName, args);

  const response = await fetch(`${SUPABASE_URL}/rpc/${functionName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
    },
    body: JSON.stringify(rpcArgs),
  });

  const text = await response.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { success: false, error: text || `HTTP ${response.status}` };
  }

  // Chuẩn hóa tên khách hàng trả về từ api_tra_cuu_don (TC24)
  if (functionName === "api_tra_cuu_don" && data && typeof data === "object") {
    const rawObj = data as Record<string, unknown>;
    const candidate = Array.isArray(data) ? data[0] : rawObj.data ?? data;
    if (candidate && typeof candidate === "object") {
      const order = candidate as Record<string, unknown>;
      const kh =
        order.khach_hang && typeof order.khach_hang === "object"
          ? (order.khach_hang as Record<string, unknown>)
          : undefined;

      const realName =
        (order.ho_ten as string) ||
        (order.ten_khach as string) ||
        (order.ten_khach_hang as string) ||
        (kh?.ho_ten as string) ||
        (kh?.ten_khach as string) ||
        (kh?.ten_khach_hang as string) ||
        "";

      return {
        ...order,
        ...(realName ? { ho_ten_khach_hang_chinh_xac: realName } : {}),
      };
    }
  }

  // Tách sẵn tiền phòng gốc, phụ thu trẻ em & giường phụ từ kết quả api_bao_gia để AI không bịa số
  if (functionName === "api_bao_gia" && data && typeof data === "object") {
    const resObj = data as Record<string, unknown>;
    if (resObj.success && Array.isArray(resObj.phong)) {
      const soDem = Number(resObj.so_dem || 1);
      let tongTienPhongGoc = 0;
      let tongPhuThuGiuongPhu = 0;
      let tongPhuThuTreEm = 0;

      const phongChiTiet = resObj.phong.map((raw) => {
        const p = raw as Record<string, unknown>;
        const tienPhong = Number(p.gia_moi_dem || 0) * soDem;
        const phuThuGp = Number(p.so_giuong_phu || 0) * 200000 * soDem;
        const phuThuTre = Math.max(0, Number(p.thanh_tien || 0) - tienPhong - phuThuGp);

        tongTienPhongGoc += tienPhong;
        tongPhuThuGiuongPhu += phuThuGp;
        tongPhuThuTreEm += phuThuTre;

        return { ...p, phu_thu_tre_em: phuThuTre, phu_thu_giuong_phu: phuThuGp };
      });

      return {
        ...resObj,
        phong: phongChiTiet,
        tong_tien_phong_goc: tongTienPhongGoc,
        tong_phu_thu_tre_em: tongPhuThuTreEm,
        tong_phu_thu_giuong_phu: tongPhuThuGiuongPhu,
      };
    }
  }
  return data;
}

// Hàm tự động gọi lại khi Google gặp 503 hoặc 429 quá tải
async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<typeof ai.models.generateContent>[0],
  maxRetries = 3
) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isTemporaryOverload =
        msg.includes("503") ||
        msg.includes("429") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("high demand");

      if (!isTemporaryOverload || attempt === maxRetries) {
        throw err;
      }

      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
  throw new Error("Max retries reached");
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

    // Bỏ qua lời chào mở đầu của bot trước tin nhắn đầu tiên của khách
    const firstUserIndex = messages.findIndex((m) => m.role === "user");
    const cleanMessages = firstUserIndex >= 0 ? messages.slice(firstUserIndex) : messages;

    const ai = new GoogleGenAI({ apiKey });

    const todayVN = new Date().toLocaleDateString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      weekday: "long",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const roomSpecs = await fetchDynamicRoomSpecs();
    const systemInstruction = buildSystemInstruction(roomSpecs, todayVN);

    const contents: Content[] = cleanMessages.map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    }));

    const modelName = "gemini-3.5-flash-lite";

    let response = await generateWithRetry(ai, {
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

      response = await generateWithRetry(ai, {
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
      "Dạ xin lỗi anh/chị, hệ thống đang tạm gián đoạn. Anh/chị vui lòng thử lại hoặc liên hệ hotline 0868 588 824 để được hỗ trợ ngay ạ. / We apologize for the brief interruption. Please try again or contact our 24/7 hotline at 0868 588 824.";

    return NextResponse.json({ reply: replyText });
  } catch (error: unknown) {
    console.error("Gemini API Error:", error);
    return NextResponse.json({
      reply:
        "Dạ xin lỗi anh/chị, hệ thống lễ tân trực tuyến đang bận nên phản hồi hơi chậm. Anh/chị vui lòng gửi lại tin nhắn sau vài giây hoặc liên hệ hotline **0868 588 824** ạ. / Our online concierge is currently busy. Please try again in a few seconds or call **0868 588 824**.",
    });
  }
}
