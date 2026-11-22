export class SheetPreviewDto {
  /** Link Google Sheet, ví dụ https://docs.google.com/spreadsheets/d/<id>/edit */
  sheetUrl!: string;
  /** Ngày bắt đầu Trip ở bước 1 ("dd/MM/yyyy" hoặc "yyyy-MM-dd") – để kiểm tra giờ Round */
  startDate?: string;
  endDate?: string;
}
