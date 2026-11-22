import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { CreateTripResponse, TripSheetResult } from '@tour/shared';
import { Card, Notice } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { retryTripSheet } from './api';

interface Props {
  result: CreateTripResponse;
  onDone: () => void;
}

/**
 * Hiện MỘT lần sau khi tạo Trip: Google Sheet vừa tạo (Trip nhập thủ công) và tài khoản
 * Guide mới + mật khẩu tạm (README sheets mục 9). Server chỉ lưu mật khẩu dạng băm.
 */
export default function CreatedAccountsPanel({ result, onDone }: Props) {
  const [copied, setCopied] = useState(false);
  const [sheet, setSheet] = useState<TripSheetResult | undefined>(result.sheet);
  const [retrying, setRetrying] = useState(false);
  const accounts = result.createdGuides;

  const text = accounts
    .map(a => `${a.fullName} – ${a.email} – mật khẩu tạm: ${a.temporaryPassword}`)
    .join('\n');

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(
        `Tài khoản Guide cho Trip ${result.code ?? ''} (đăng nhập lần đầu sẽ phải đổi mật khẩu):\n${text}`,
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function retry() {
    setRetrying(true);
    try {
      setSheet(await retryTripSheet(result.tripId));
    } catch (err) {
      setSheet({
        status: 'FAILED',
        message: err instanceof ApiError ? err.message : 'Không kết nối được máy chủ',
      });
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div className="ui-page">
      <section className="ui-card">
        <div className="result-hero">
          <span className="result-icon">
            <CheckCircle2 size={26} />
          </span>
          <div>
            <h1 className="ui-page-title">Đã tạo Trip {result.code}</h1>
            {result.counts && (
              <p className="ui-page-sub">
                {result.counts.passengers} hành khách · {result.counts.buses} xe ·{' '}
                {result.counts.rounds} Round
                {result.counts.excused > 0 &&
                  ` · ${result.counts.excused} lượt không tham gia đã ghi nhận`}
              </p>
            )}
          </div>
        </div>
      </section>

      {sheet && (
        <Card
          title="Google Sheet của Trip"
          icon={
            <span className="ui-icon-box">
              <FileSpreadsheet size={18} />
            </span>
          }
        >
          {sheet.status === 'CREATED' ? (
            <Notice
              tone="success"
              title="Đã tạo Google Sheet và lưu vào Trip"
              action={
                sheet.url && (
                  <a
                    className="btn btn-secondary btn-sm"
                    href={sheet.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={16} /> Mở Sheet
                  </a>
                )
              }
            >
              Sheet có đủ 5 tab như dữ liệu vừa nhập. Từ giờ có thể sửa trên Sheet và đồng bộ lại.
            </Notice>
          ) : (
            <Notice
              tone="warning"
              title={
                sheet.status === 'NOT_CONFIGURED'
                  ? 'Chưa cấu hình tạo Google Sheet'
                  : 'Chưa tạo được Google Sheet'
              }
              action={
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={retrying}
                  onClick={() => void retry()}
                >
                  {retrying ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />} Thử
                  lại tạo Sheet
                </button>
              }
            >
              {sheet.message ?? 'Trip vẫn được tạo bình thường. Có thể thử lại sau ở trang Trip.'}
            </Notice>
          )}
        </Card>
      )}

      {result.replayed && (
        <Notice tone="info" title="Trip này đã được tạo từ lần bấm trước">
          Mật khẩu tạm của Guide mới chỉ hiện ở lần đó – nếu chưa kịp lưu, đặt lại mật khẩu ở trang
          Tài khoản.
        </Notice>
      )}
      {result.reactivatedGuides.length > 0 && (
        <Notice tone="info">Đã mở lại tài khoản: {result.reactivatedGuides.join(', ')}</Notice>
      )}

      {accounts.length > 0 && (
        <Card
          title={`${accounts.length} tài khoản Guide mới`}
          subtitle="Mật khẩu tạm chỉ hiện một lần – sao chép và gửi cho từng Guide (Zalo/SMS) trước khi rời trang. Guide phải đổi mật khẩu ở lần đăng nhập đầu."
          icon={
            <span className="ui-icon-box">
              <KeyRound size={18} />
            </span>
          }
          actions={
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void copyAll()}>
              <Copy size={14} /> {copied ? 'Đã sao chép' : 'Sao chép tất cả'}
            </button>
          }
        >
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Họ tên</th>
                  <th>Email</th>
                  <th>Mật khẩu tạm</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map(a => (
                  <tr key={a.email}>
                    <td className="ui-strong">{a.fullName}</td>
                    <td>{a.email}</td>
                    <td>
                      <code className="temp-password">{a.temporaryPassword}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="wizard-footer">
        <span className="wizard-footer-spacer" />
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            if (
              accounts.length > 0 &&
              !copied &&
              !window.confirm(
                'Bạn chưa sao chép mật khẩu tạm. Rời trang thì không xem lại được. Tiếp tục?',
              )
            )
              return;
            onDone();
          }}
        >
          Về danh sách Trip
        </button>
      </div>
    </div>
  );
}
