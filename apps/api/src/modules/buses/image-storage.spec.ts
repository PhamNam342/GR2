import { ConfigService } from '@nestjs/config';
import { CloudinaryImageStorage } from './image-storage.js';

const make = (folder = 'tour/buses') =>
  new CloudinaryImageStorage(
    new ConfigService({
      uploads: {
        cloudinary: {
          cloudName: 'demo',
          apiKey: 'key',
          apiSecret: 'abcd',
          folder,
          maxWidth: 1600,
        },
      },
    }),
  );

describe('CloudinaryImageStorage', () => {
  it('ký tham số đúng ví dụ trong tài liệu Cloudinary', () => {
    // https://cloudinary.com/documentation/authentication_signatures (secret "abcd")
    expect(
      make().sign({
        timestamp: '1315060510',
        public_id: 'sample_image',
        eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
      }),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });

  it('tải ảnh: gửi file + chữ ký, trả secure_url', async () => {
    const s = make();
    const calls: Array<{ url: string; form: FormData }> = [];
    s.fetchImpl = async (url, init) => {
      calls.push({ url: url as string, form: init!.body as FormData });
      return Response.json({
        secure_url:
          'https://res.cloudinary.com/demo/image/upload/v1/tour/buses/x.jpg',
      });
    };
    const url = await s.save('bus-1', Buffer.from([0xff, 0xd8, 0xff]), 'jpg');
    expect(url).toBe(
      'https://res.cloudinary.com/demo/image/upload/v1/tour/buses/x.jpg',
    );
    expect(calls[0].url).toBe(
      'https://api.cloudinary.com/v1_1/demo/image/upload',
    );
    const f = calls[0].form;
    expect(f.get('public_id')).toMatch(/^tour\/buses\/bus-1-[0-9a-f]{12}$/);
    expect(f.get('transformation')).toBe('c_limit,w_1600');
    expect(f.get('api_key')).toBe('key');
    expect(f.get('signature')).toBe(
      s.sign({
        public_id: f.get('public_id') as string,
        timestamp: f.get('timestamp') as string,
        transformation: 'c_limit,w_1600',
      }),
    );
    expect((f.get('file') as Blob).type).toBe('image/jpeg');
  });

  it('lỗi từ Cloudinary → 503 kèm lý do', async () => {
    const s = make();
    s.fetchImpl = async () =>
      Response.json(
        { error: { message: 'Invalid Signature' } },
        { status: 401 },
      );
    await expect(s.save('b', Buffer.from([1]), 'png')).rejects.toMatchObject({
      response: {
        code: 'IMAGE_STORAGE_FAILED',
        message: 'Cloudinary từ chối (Invalid Signature)',
      },
    });
    s.fetchImpl = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(s.save('b', Buffer.from([1]), 'png')).rejects.toMatchObject({
      status: 503,
    });
  });

  it('public_id chỉ lấy từ ảnh của đúng cloud + thư mục; xóa gọi destroy', async () => {
    const s = make();
    expect(
      s.publicIdOf(
        'https://res.cloudinary.com/demo/image/upload/v1733/tour/buses/abc-12.webp',
      ),
    ).toBe('tour/buses/abc-12');
    expect(
      s.publicIdOf(
        'https://res.cloudinary.com/other/image/upload/v1/tour/buses/a.jpg',
      ),
    ).toBeNull();
    expect(
      s.publicIdOf(
        'https://res.cloudinary.com/demo/image/upload/v1/khac/a.jpg',
      ),
    ).toBeNull();
    expect(s.publicIdOf('/api/uploads/buses/a.jpg')).toBeNull();

    const forms: FormData[] = [];
    s.fetchImpl = async (_u, init) => {
      forms.push(init!.body as FormData);
      return Response.json({ result: 'ok' });
    };
    await s.remove(
      'https://res.cloudinary.com/demo/image/upload/v9/tour/buses/abc.jpg',
    );
    await s.remove('/api/uploads/buses/a.jpg');
    expect(forms).toHaveLength(1);
    expect(forms[0].get('public_id')).toBe('tour/buses/abc');
    expect(forms[0].get('invalidate')).toBe('true');
  });
});
