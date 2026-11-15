import { parseCookies } from './cookie.util.js';

describe('parseCookies', () => {
  it('đọc nhiều cookie', () => {
    expect(parseCookies('a=1; tour_rt=abc.def; b=x')).toEqual({
      a: '1',
      tour_rt: 'abc.def',
      b: 'x',
    });
  });

  it('giải mã URL và giữ dấu = trong giá trị', () => {
    expect(parseCookies('t=a%20b; jwt=x.y=z')).toEqual({
      t: 'a b',
      jwt: 'x.y=z',
    });
  });

  it('header rỗng hoặc sai định dạng', () => {
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies('khongcobang; =x')).toEqual({});
  });

  it('cookie trùng tên thì lấy giá trị đầu tiên', () => {
    expect(parseCookies('a=1; a=2')).toEqual({ a: '1' });
  });
});
