import { Injectable, Logger } from '@nestjs/common';
import type { SheetPreviewResponse } from '@tour/shared';
import { UsersService } from '../users/users.service.js';
import { SheetPreviewDto } from './dto/sheet-preview.dto.js';
import { GoogleSheetsClient } from './google-sheets.client.js';
import { SheetReadException } from './sheet-read.exception.js';
import { buildSheetPreview, REQUIRED_TAB_NAMES } from './sheet-preview.js';
import { parseSpreadsheetId } from './sheet-text.util.js';

@Injectable()
export class SheetsService {
  private readonly logger = new Logger(SheetsService.name);

  constructor(
    private readonly sheetsClient: GoogleSheetsClient,
    private readonly usersService: UsersService,
  ) {}

  /** Email service account để màn hình bước 1 hướng dẫn Admin chia sẻ Sheet */
  get serviceAccountEmail(): string {
    return this.sheetsClient.serviceAccountEmail;
  }

  /**
   * Đọc + kiểm tra Sheet, KHÔNG ghi database (README mục 2, 7).
   */
  async preview(
    dto: SheetPreviewDto | undefined,
  ): Promise<SheetPreviewResponse> {
    const spreadsheetId = parseSpreadsheetId(dto?.sheetUrl);
    if (!spreadsheetId) {
      throw new SheetReadException(
        'SHEET_URL_INVALID',
        'Link không phải Google Sheet (cần dạng https://docs.google.com/spreadsheets/d/...)',
      );
    }

    const raw = await this.sheetsClient.readSpreadsheet(
      spreadsheetId,
      REQUIRED_TAB_NAMES,
    );
    const result = await buildSheetPreview(
      raw,
      { tripStartDate: dto?.startDate, tripEndDate: dto?.endDate },
      async (email) => {
        const user = await this.usersService.findByEmail(email);
        return user
          ? { role: user.role?.code ?? 'GUIDE', isActive: user.isActive }
          : null;
      },
    );

    // Không log nội dung (có SĐT hành khách) – chỉ log số liệu
    this.logger.log(
      `Preview Sheet ${spreadsheetId}: ${result.summary.passengers} khách, ` +
        `${result.summary.errors} lỗi, ${result.summary.warnings} cảnh báo`,
    );
    return result;
  }
}
