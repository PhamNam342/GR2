import { registerAs } from '@nestjs/config';

/** cloudinary://<api_key>:<api_secret>@<cloud_name> (chuỗi "API environment variable" trên Cloudinary Console) */
function parseCloudinaryUrl(raw: string | undefined) {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (
      u.protocol !== 'cloudinary:' ||
      !u.hostname ||
      !u.username ||
      !u.password
    )
      return null;
    return {
      cloudName: u.hostname,
      apiKey: decodeURIComponent(u.username),
      apiSecret: decodeURIComponent(u.password),
    };
  } catch {
    return null;
  }
}

/** Lưu ảnh xe (modules/buses/README.md) */
export default registerAs('uploads', () => {
  const fromUrl = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
  const cloudinary = {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || fromUrl?.cloudName || '',
    apiKey: process.env.CLOUDINARY_API_KEY || fromUrl?.apiKey || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || fromUrl?.apiSecret || '',
    /** Thư mục trên Cloudinary */
    folder: (process.env.CLOUDINARY_FOLDER || 'tour-attendance/buses').replace(
      /^\/+|\/+$/g,
      '',
    ),
    /** Ảnh rộng hơn được thu nhỏ khi lưu (đỡ dung lượng) */
    maxWidth: Number(process.env.CLOUDINARY_MAX_WIDTH) || 1600,
  };
  const hasCloudinary = Boolean(
    cloudinary.cloudName && cloudinary.apiKey && cloudinary.apiSecret,
  );
  const requested = process.env.IMAGE_STORAGE;
  return {
    /** cloudinary nếu có khóa Cloudinary (hoặc IMAGE_STORAGE=cloudinary), không thì lưu đĩa */
    driver: (requested === 'local' || requested === 'cloudinary'
      ? requested
      : hasCloudinary
        ? 'cloudinary'
        : 'local') as 'local' | 'cloudinary',
    cloudinary,
  };
});
