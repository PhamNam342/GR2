import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  fullName: string;
  /** session ID – mỗi lần đăng nhập trên một thiết bị là một phiên */
  sid: string;
  /** JWT ID – định danh token để đưa vào blacklist */
  jti: string;
  /** thời điểm ký (ms), so với mốc revoked_at */
  ts: number;
  iat: number;
  exp: number;
}

export const CurrentUser = createParamDecorator(
  (data: keyof JwtPayload | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as JwtPayload;

    return data ? user?.[data] : user;
  },
);
