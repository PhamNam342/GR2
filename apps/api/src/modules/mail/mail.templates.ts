import type { MailMessage } from './mail.service.js';

/** Mẫu email tiếng Việt (giao diện: canvas "Quản lý tài khoản", artboard 5) */

const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ] as string,
  );

const ROLE_LABEL = { ADMIN: 'Admin', GUIDE: 'Guide' } as const;

function layout(bodyHtml: string): string {
  return `<!doctype html><html lang="vi"><body style="margin:0;background:#f5f7fb;font-family:Inter,'Segoe UI',Arial,sans-serif;color:#182230">
<div style="max-width:520px;margin:0 auto;padding:28px 16px">
<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:26px 24px;font-size:14px;line-height:22px">
<p style="margin:0 0 18px;font-weight:700"><span style="display:inline-block;width:28px;height:28px;line-height:28px;text-align:center;border-radius:8px;background:#316bee;color:#fff;margin-right:8px">T</span>Tour Attendance</p>
${bodyHtml}
</div></div></body></html>`;
}

function credentialsBox(email: string, password: string): string {
  return `<table role="presentation" style="width:100%;border-collapse:collapse;background:#f9fafc;border:1px solid #e3e8f0;border-radius:10px;margin:14px 0">
<tr><td style="padding:10px 14px;color:#667085">Email</td><td style="padding:10px 14px;text-align:right;font-weight:600">${escapeHtml(email)}</td></tr>
<tr><td style="padding:10px 14px;color:#667085;border-top:1px solid #e3e8f0">Mật khẩu</td><td style="padding:10px 14px;text-align:right;border-top:1px solid #e3e8f0"><code style="font-family:Menlo,Consolas,monospace;font-size:15px;background:#fff;border:1px solid #d0d5dd;border-radius:6px;padding:3px 8px">${escapeHtml(password)}</code></td></tr>
</table>`;
}

const FOOTER = `<p style="margin:18px 0 0;padding-top:12px;border-top:1px solid #e3e8f0;font-size:12px;color:#667085">Đừng chuyển tiếp email này cho người khác. Nếu bạn không biết về tài khoản này, hãy báo cho đơn vị tổ chức tour.</p>`;

function whereToLogin(role: 'ADMIN' | 'GUIDE', webUrl: string) {
  return role === 'GUIDE'
    ? {
        text: 'Mở app Tour Attendance và đăng nhập bằng',
        html: 'Mở <b>app Tour Attendance</b> và đăng nhập bằng:',
      }
    : {
        text: `Mở ${webUrl}/login và đăng nhập bằng`,
        html: `Mở <a href="${escapeHtml(webUrl)}/login" style="color:#316bee">Admin Web</a> và đăng nhập bằng:`,
      };
}

/** Admin tạo tài khoản (trang Tài khoản hoặc tạo Trip) */
export function accountCreatedMail(input: {
  to: string;
  fullName: string;
  role: 'ADMIN' | 'GUIDE';
  password: string;
  createdBy?: string | null;
  webUrl: string;
}): MailMessage {
  const role = ROLE_LABEL[input.role];
  const by = input.createdBy ? ` ${input.createdBy}` : '';
  const where = whereToLogin(input.role, input.webUrl);
  const change =
    input.role === 'GUIDE'
      ? 'Tôi → Đổi mật khẩu'
      : 'menu tài khoản → Đổi mật khẩu';
  return {
    to: input.to,
    subject: `Tài khoản ${role} của bạn đã sẵn sàng – Tour Attendance`,
    text: [
      `Xin chào ${input.fullName},`,
      ``,
      `Admin${by} đã tạo cho bạn tài khoản ${role} trên Tour Attendance.`,
      `${where.text}:`,
      `  Email: ${input.to}`,
      `  Mật khẩu: ${input.password}`,
      ``,
      `Bạn có thể giữ mật khẩu này, hoặc đổi trong ${change}.`,
    ].join('\n'),
    html: layout(`<p style="margin:0 0 10px">Xin chào <b>${escapeHtml(input.fullName)}</b>,</p>
<p style="margin:0">Admin<b>${escapeHtml(by)}</b> đã tạo cho bạn tài khoản <b>${role}</b>. ${where.html}</p>
${credentialsBox(input.to, input.password)}
<p style="margin:0;font-size:13px;color:#475467">Bạn có thể giữ mật khẩu này, hoặc đổi trong <b>${change}</b>.</p>
${FOOTER}`),
  };
}

/** Admin "Gửi mật khẩu mới qua email" hoặc người dùng xác nhận "Quên mật khẩu" */
export function newPasswordMail(input: {
  to: string;
  fullName: string;
  role: 'ADMIN' | 'GUIDE';
  password: string;
  reason: 'admin' | 'forgot';
  webUrl: string;
}): MailMessage {
  const why =
    input.reason === 'admin'
      ? 'Admin đã đặt lại mật khẩu tài khoản của bạn.'
      : 'Bạn vừa xác nhận yêu cầu “Quên mật khẩu”.';
  const where = whereToLogin(input.role, input.webUrl);
  return {
    to: input.to,
    subject: 'Mật khẩu mới cho tài khoản của bạn – Tour Attendance',
    text: [
      `Xin chào ${input.fullName},`,
      ``,
      `${why} Mật khẩu cũ không còn dùng được.`,
      `${where.text}:`,
      `  Email: ${input.to}`,
      `  Mật khẩu: ${input.password}`,
      ``,
      `Bạn có thể đổi lại mật khẩu sau khi đăng nhập.`,
    ].join('\n'),
    html: layout(`<p style="margin:0 0 10px">Xin chào <b>${escapeHtml(input.fullName)}</b>,</p>
<p style="margin:0">${why} Mật khẩu cũ không còn dùng được. ${where.html}</p>
${credentialsBox(input.to, input.password)}
<p style="margin:0;font-size:13px;color:#475467">Bạn có thể đổi lại mật khẩu sau khi đăng nhập.</p>
${FOOTER}`),
  };
}

/** Bước 1 của "Quên mật khẩu": email xác nhận, chưa đổi gì */
export function forgotPasswordConfirmMail(input: {
  to: string;
  fullName: string;
  link: string;
  expiresInMin: number;
}): MailMessage {
  return {
    to: input.to,
    subject: 'Xác nhận gửi mật khẩu mới – Tour Attendance',
    text: [
      `Xin chào ${input.fullName},`,
      ``,
      `Có người (có thể là bạn) vừa yêu cầu mật khẩu mới cho tài khoản ${input.to}.`,
      `Nếu đúng là bạn, mở đường dẫn sau và bấm "Gửi mật khẩu mới cho tôi" (hết hạn sau ${input.expiresInMin} phút):`,
      input.link,
      ``,
      `Nếu không phải bạn, hãy bỏ qua email này – mật khẩu hiện tại vẫn dùng được.`,
    ].join('\n'),
    html: layout(`<p style="margin:0 0 10px">Xin chào <b>${escapeHtml(input.fullName)}</b>,</p>
<p style="margin:0 0 16px">Có người (có thể là bạn) vừa yêu cầu mật khẩu mới cho tài khoản <b>${escapeHtml(input.to)}</b>.</p>
<p style="margin:0 0 16px"><a href="${escapeHtml(input.link)}" style="display:inline-block;background:#316bee;color:#fff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:8px">Gửi mật khẩu mới cho tôi</a></p>
<p style="margin:0;font-size:13px;color:#475467">Đường dẫn hết hạn sau ${input.expiresInMin} phút và chỉ dùng được một lần. Nếu không phải bạn, hãy bỏ qua email này – mật khẩu hiện tại vẫn dùng được.</p>
${FOOTER}`),
  };
}
