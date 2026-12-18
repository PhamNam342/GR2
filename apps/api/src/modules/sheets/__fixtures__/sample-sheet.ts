/**
 * Dữ liệu mẫu đúng định dạng 5 tab (README mục 4), giống Google trả về với FORMATTED_VALUE.
 * Dùng cho unit test và sinh file Sheet mẫu.
 */
export const SAMPLE_TITLE = 'Hạ Long T10';

export function sampleTabs(): Record<string, string[][]> {
  return {
    'Hành khách': [
      [
        'Mã',
        'Họ tên',
        'Số điện thoại',
        'Xe dự kiến',
        'Ghi chú',
        'Tham gia',
        'Không tham gia Round',
      ],
      ['P001', 'Nguyễn Văn An', '0901 234 567', 'BUS01', '', 'TRUE', ''],
      ['P002', 'Trần Thị Bình', '0902 345 678', 'BUS01', 'Ăn chay', 'TRUE', ''],
      ['P003', 'Lê Hoàng Cường', '0903 456 789', 'BUS02', '', 'TRUE', ''],
      ['P004', 'Phạm Thu Dung', '0904 567 890', 'BUS02', '', 'TRUE', ''],
      ['P005', 'Hoàng Minh Em', '0905 678 901', 'BUS03', '', 'TRUE', ''],
      ['P006', 'Đinh Thu Lan', '0906 789 012', 'BUS01', '', 'TRUE', '2'],
      ['P007', 'Mai Quốc Việt', '0907 111 222', 'BUS01', 'Say xe', 'TRUE', ''],
      [
        'P008',
        'Ngô Bảo Châu',
        '0908 901 234',
        'BUS02',
        '',
        'TRUE',
        'Round 2, 3',
      ],
      ['P009', 'Vũ Quang Huy', '0909 012 345', 'BUS03', '', 'TRUE', ''],
      [
        'P010',
        'Bùi Thị Hương',
        '0810 123 456',
        'BUS03',
        'Báo hủy',
        'FALSE',
        '',
      ],
    ],
    Xe: [
      ['Mã xe', 'Biển số', 'Sức chứa', 'Ghi chú', 'Tài xế', 'SĐT tài xế'],
      ['BUS01', '29B-123.45', '45', '', 'Phạm Văn Tài', '0912 345 678'],
      ['BUS02', '29B-234.56', '45', '', '', ''],
      ['BUS03', '30A-345.67', '29', '', 'Đỗ Văn Hùng', '+84 988 777 666'],
    ],
    Round: [
      ['Thứ tự', 'Tên', 'Thời gian', 'Ghi chú'],
      ['1', 'Đón khách', '20/10/2026 06:30', ''],
      ['2', 'Nghỉ giữa đường', '20/10/2026 10:15', ''],
      ['3', 'Trả khách', '22/10/2026 17:45', ''],
    ],
    Guide: [
      ['Email', 'Họ tên', 'Số điện thoại'],
      ['tran.minh@tour.vn', 'Trần Minh', '0911 111 111'],
      ['nguyen.ha@tour.vn', 'Nguyễn Hà', '0911 222 222'],
      ['vo.khanh@tour.vn', 'Võ Khánh', '0911 333 333'],
      ['le.lan@tour.vn', 'Lê Lan', '0922 222 222'],
      ['do.quan@tour.vn', 'Đỗ Quân', '0922 333 333'],
      ['pham.hung@tour.vn', 'Phạm Hùng', '0933 111 111'],
      ['bui.thao@tour.vn', 'Bùi Thảo', '0933 222 222'],
    ],
    'Phân công': [
      ['Xe', '1', '2', '3'],
      ['BUS01', 'tran.minh@tour.vn', 'nguyen.ha@tour.vn', 'vo.khanh@tour.vn'],
      ['BUS02', 'le.lan@tour.vn', 'le.lan@tour.vn', 'do.quan@tour.vn'],
      ['BUS03', 'pham.hung@tour.vn', 'bui.thao@tour.vn', 'pham.hung@tour.vn'],
    ],
  };
}

/** Bản sao sâu để test sửa thoải mái */
export function cloneTabs(): Record<string, string[][]> {
  return JSON.parse(JSON.stringify(sampleTabs())) as Record<string, string[][]>;
}
