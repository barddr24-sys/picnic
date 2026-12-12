/**
 * Canonical default trip and 40 checklist rows faithfully transcribed
 * from File_picnic.pdf (Pages 1 & 2). Used strictly for initial SQLite
 * database seeding and explicit user-confirmed reset.
 */

export const DEFAULT_TRIP_SEED = {
  title: "ĐẠI HỘI THOÁT LY CÔNG VIỆC - CHIẾN DỊCH GIẢI CỨU DẠ DÀY",
  subtitle: "DANH SÁCH TIẾP TẾ LƯƠNG THỰC CHO CHUYẾN PICNIC 16/12",
  motto: "Phương châm: Lúc đi hết mình – Lúc ăn hết sức – Lúc về hết tiền!",
  tripDate: "16/12",
  memberCount: 4,
} as const;

export const DEFAULT_PDF_ITEMS: readonly string[] = [
  "Thịt nạc vai",
  "Ba chỉ lưng",
  "Sườn",
  "Lòng heo",
  "Tôm",
  "Lạp xưởng",
  "Dưa hấu",
  "Dưa chuột",
  "Xoài",
  "Ngô",
  "Khoai lang",
  "Kim chi",
  "Rau sống",
  "Sốt chấm thịt",
  "Muối Chinsu",
  "Tương ớt",
  "Nước ngọt",
  "Nước lọc",
  "Bột ớt Trung Quốc",
  "Bánh mì nướng",
  "Bát",
  "Đũa",
  "Cốc",
  "Khay bạc",
  "Que xiên",
  "Giấy khô",
  "Giấy ướt",
  "Gà",
  // Rows 29-30 (Page 1 blank rows) & Rows 31-40 (Page 2 blank rows)
  "",
  "",
  "",
  "",
  "",
  "",
  "",
  "",
  "",
  "",
  "",
  "",
];

