import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Mail,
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
 * Sau khi tạo Trip: Google Sheet vừa tạo (Trip nhập thủ công) và tài khoản Guide mới.
 * Mật khẩu đã gửi thẳng vào email từng Guide – Admin không thấy (modules/users/README.md).
 */
export default function CreatedAccountsPanel({ result, onDone }: Props) {
  const [sheet, setSheet] = useState<TripSheetResult | undefined>(result.sheet);
  const [retrying, setRetrying] = useState(false);
  const accounts = result.createdGuides;
  const failed = accounts.filter(a => !a.emailSent);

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
          Email mật khẩu cho Guide mới đã gửi ở lần đó.
        </Notice>
      )}
      {result.reactivatedGuides.length > 0 && (
        <Notice tone="info">Đã mở lại tài khoản: {result.reactivatedGuides.join(', ')}</Notice>
      )}

      {accounts.length > 0 && (
        <Card
          title={`${accounts.length} tài khoản Guide mới`}
          subtitle="Hệ thống đã gửi email đăng nhập và mật khẩu cho từng Guide. Guide mở app và đăng nhập được ngay; muốn thì tự đổi mật khẩu."
          icon={
            <span className="ui-icon-box">
              <Mail size={18} />
            </span>
          }
        >
          {failed.length > 0 && (
            <Notice
              tone="warning"
              title={`Chưa gửi được email cho ${failed.length} Guide`}
              action={
                <Link className="btn btn-secondary btn-sm" to="/accounts?status=never_logged_in">
                  Mở trang Tài khoản
                </Link>
              }
            >
              Kiểm tra cấu hình email, rồi vào Tài khoản → chọn Guide → “Gửi mật khẩu mới qua
              email”.
            </Notice>
          )}
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Họ tên</th>
                  <th>Email</th>
                  <th>Gửi mật khẩu</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map(a => (
                  <tr key={a.email}>
                    <td className="ui-strong">{a.fullName}</td>
                    <td>{a.email}</td>
                    <td>
                      {a.emailSent ? (
                        <span className="chip chip-success">
                          <CheckCircle2 size={12} /> Đã gửi email
                        </span>
                      ) : (
                        <span className="chip chip-warning">
                          <AlertTriangle size={12} /> Gửi lỗi
                        </span>
                      )}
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
          onClick={onDone}
        >
          Về danh sách Trip
        </button>
      </div>
    </div>
  );
}
