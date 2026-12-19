/** Chuỗi có đúng dạng UUID không – kiểm tra trước khi đưa vào câu SQL kiểu uuid */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}
