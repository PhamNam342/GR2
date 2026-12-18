import { detectImage } from './bus-image.js';

describe('detectImage', () => {
  it('nhận JPEG, PNG, WebP theo magic bytes', () => {
    expect(detectImage(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0]))).toBe(
      'jpg',
    );
    expect(
      detectImage(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]),
      ),
    ).toBe('png');
    expect(
      detectImage(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'binary')),
    ).toBe('webp');
  });

  it('từ chối file khác dù đặt tên / Content-Type là ảnh', () => {
    expect(
      detectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    ).toBeNull();
    expect(detectImage(Buffer.from('GIF89a'))).toBeNull();
    expect(
      detectImage(Buffer.from('RIFF\x00\x00\x00\x00WAVE', 'binary')),
    ).toBeNull();
    expect(detectImage(Buffer.alloc(0))).toBeNull();
  });
});
