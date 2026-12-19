import { passwordProblems } from '@tour/shared';
import { generatePassword } from '../../common/utils/generated-password.util.js';
import {
  accountCreatedMail,
  forgotPasswordConfirmMail,
  newPasswordMail,
} from './mail.templates.js';

describe('mẫu email', () => {
  const webUrl = 'https://admin.tour.vn';

  it('email tạo tài khoản có email + mật khẩu ở cả bản text và HTML', () => {
    const m = accountCreatedMail({
      to: 'duc@tour.vn',
      fullName: 'Trần Minh Đức',
      role: 'GUIDE',
      password: 'Abc123xyzQwe',
      createdBy: 'Phạm Quang Nam',
      webUrl,
    });
    expect(m.subject).toContain('Guide');
    expect(m.text).toContain('Mật khẩu: Abc123xyzQwe');
    expect(m.html).toContain('Abc123xyzQwe');
    expect(m.text).toContain('Tôi → Đổi mật khẩu');
  });

  it('Admin được chỉ tới Admin Web', () => {
    const m = accountCreatedMail({
      to: 'a@tour.vn',
      fullName: 'A',
      role: 'ADMIN',
      password: 'Abc123xyzQwe',
      webUrl,
    });
    expect(m.text).toContain(`${webUrl}/login`);
  });

  it('chống chèn HTML qua họ tên', () => {
    const m = newPasswordMail({
      to: 'x@tour.vn',
      fullName: '<img src=x onerror=alert(1)>',
      role: 'GUIDE',
      password: 'Abc123xyzQwe',
      reason: 'admin',
      webUrl,
    });
    expect(m.html).not.toContain('<img src=x');
    expect(m.html).toContain('&lt;img');
  });

  it('email xác nhận quên mật khẩu chứa link, chưa chứa mật khẩu', () => {
    const m = forgotPasswordConfirmMail({
      to: 'x@tour.vn',
      fullName: 'X',
      link: `${webUrl}/quen-mat-khau/xac-nhan?token=abc`,
      expiresInMin: 60,
    });
    expect(m.text).toContain('xac-nhan?token=abc');
    expect(m.text).not.toContain('Mật khẩu:');
  });
});

describe('quy tắc mật khẩu', () => {
  it.each([
    ['ngắn', 'ab1', ['Ít nhất 8 ký tự']],
    ['không có số', 'abcdefgh', ['Có cả chữ và số']],
    ['không có chữ', '12345678', ['Có cả chữ và số']],
    ['hợp lệ', 'MatKhau2026', []],
  ])('%s', (_label, password, expected) => {
    expect(passwordProblems(password)).toEqual(expected);
  });

  it('không trùng mật khẩu hiện tại / email', () => {
    expect(passwordProblems('MatKhau2026', { current: 'MatKhau2026' })).toEqual(
      ['Khác mật khẩu hiện tại'],
    );
    expect(
      passwordProblems('guide1@tour.vn', { email: 'Guide1@tour.vn' }),
    ).toContain('Không trùng email');
  });

  it('mật khẩu hệ thống tạo luôn đạt quy tắc', () => {
    for (let i = 0; i < 200; i++) {
      expect(passwordProblems(generatePassword())).toEqual([]);
    }
  });
});
