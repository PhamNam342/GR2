#!/usr/bin/env bash

# ==============================================================================
# TOUR MANAGEMENT SYSTEM - PROJECT BOOTSTRAP (VERSION 2 - HOÀN THIỆN)
# Kiến trúc: Monorepo + NestJS + React (Vite) + Expo + PostgreSQL + Redis + EMQX + Nginx
#
# Cách sử dụng:
#   chmod +x setup_v2.sh
#   ./setup_v2.sh
#
# Yêu cầu hệ thống:
#   Node.js >= 22
#   pnpm >= 9
#   Git
#   Docker & Docker Compose (để chạy hạ tầng CSDL, Cache, MQTT)
# ==============================================================================

# Thiết lập chế độ nghiêm ngặt cho shell:
# -E: Bẫy lỗi ERR được kế thừa bởi các hàm con
# -e: Dừng script ngay khi có lệnh gặp lỗi
# -u: Báo lỗi nếu truy cập biến chưa được khai báo
# -o pipefail: Bắt lỗi ở bất kỳ vị trí nào trong chuỗi lệnh pipe (|)
set -Eeuo pipefail

# ==============================================================================
# 0. CẤU HÌNH TERMINAL & TIỆN ÍCH GHI LOG TRỰC QUAN
# ==============================================================================

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Hàm ghi log thông tin
log() {
  echo -e "${BLUE}[INFO]${NC} $1"
}

# Hàm ghi log thành công
success() {
  echo -e "${GREEN}[SUCCESS]${NC} $1"
}

# Hàm ghi log cảnh báo
warn() {
  echo -e "${YELLOW}[WARNING]${NC} $1"
}

# Hàm ghi log lỗi
error() {
  echo -e "${RED}[ERROR]${NC} $1"
}

# Bẫy lỗi: Tự động in chính xác số dòng xảy ra lỗi nếu script dừng đột ngột
trap 'error "Script thất bại tại dòng ${LINENO}. Vui lòng kiểm tra thông báo lỗi chi tiết ở trên."' ERR

# Hàm kiểm tra sự tồn tại của các công cụ bắt buộc trên máy
require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    error "Không tìm thấy công cụ bắt buộc: $1. Hãy cài đặt trước khi chạy script."
    exit 1
  fi
}

# Kiểm tra môi trường tiên quyết
require_command node
require_command pnpm
require_command git

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 22 ]; then
  error "Yêu cầu Node.js phiên bản >= 22. Phiên bản hiện tại của máy: $(node -v)"
  exit 1
fi

PNPM_VERSION=$(pnpm --version)
export PNPM_VERSION

echo ""
echo -e "${BLUE}==============================================================${NC}"
echo -e "${BLUE}       TOUR MANAGEMENT SYSTEM - PROJECT BOOTSTRAP (V2)        ${NC}"
echo -e "${BLUE}==============================================================${NC}"
echo ""
log "Node.js runtime: $(node -v)"
log "pnpm package manager: $PNPM_VERSION"
log "Bắt đầu khởi tạo codebase chuẩn chỉ..."

# ==============================================================================
# 1. ROOT MONOREPO SETUP
# ==============================================================================
# Chú thích:
# - Tạo kho Git nếu chưa có.
# - Thiết lập pnpm-workspace.yaml để gom quản lý apps/* và packages/*.
# - .npmrc với 'node-linker=hoisted': CỰC KỲ QUAN TRỌNG để Metro bundler của React Native
#   Expo không bị lỗi symlink khi chạy trong monorepo pnpm.
# - Dùng Node.js inline script để cập nhật package.json sạch sẽ, không lo lỗi format.
# ==============================================================================

log "[1/8] Khởi tạo Monorepo gốc (Root Configuration)..."

# Khởi tạo Git
if [ ! -d ".git" ]; then
  git init
fi

# Khởi tạo package.json gốc nếu chưa có
if [ ! -f "package.json" ]; then
  cat <<'EOF' > package.json
{
  "name": "tour-management-system",
  "version": "1.0.0",
  "private": true
}
EOF
fi

# Cập nhật scripts và metadata vào root package.json bằng Node.js script an toàn
node <<'NODE'
const fs = require('fs');
const file = 'package.json';
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));

pkg.name = pkg.name || 'tour-management-system';
pkg.private = true;
pkg.packageManager = `pnpm@${process.env.PNPM_VERSION}`;
pkg.engines = {
  ...pkg.engines,
  node: '>=22'
};

pkg.scripts = {
  ...pkg.scripts,
  // Khởi động các ứng dụng
  'dev:api': 'pnpm --filter @tour/api dev',
  'dev:web': 'pnpm --filter @tour/admin-web dev',
  'dev:mobile': 'pnpm --filter @tour/mobile start',

  // Quản lý hạ tầng Docker Compose (CSDL, Cache, MQTT, Nginx)
  'dev:infra': 'docker compose -f infra/docker-compose.yml up -d',
  'dev:infra:down': 'docker compose -f infra/docker-compose.yml down',
  'dev:scale': 'docker compose -f infra/docker-compose.yml -f infra/docker-compose.scale.yml up -d --build',

  // Quản lý chất lượng mã nguồn & Build
  'build': 'pnpm -r --if-present run build',
  'typecheck': 'pnpm -r --if-present run typecheck',
  'test': 'pnpm -r --if-present run test',
  'format': 'prettier --write "**/*.{ts,tsx,js,jsx,json,md,yml,yaml}"',
  'format:check': 'prettier --check "**/*.{ts,tsx,js,jsx,json,md,yml,yaml}"'
};

fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
NODE

# pnpm workspace: Chỉ định các thư mục gói con
cat <<'EOF' > pnpm-workspace.yaml
packages:
  - "apps/*"
  - "packages/*"
EOF

# .npmrc: Hoisting phẳng dependencies để Expo React Native hoạt động ổn định
cat <<'EOF' > .npmrc
node-linker=hoisted
shamefully-hoist=true
auto-install-peers=true
prefer-workspace-packages=true
EOF

# tsconfig.base.json: Cấu hình TypeScript nền tảng cho mọi package kế thừa
cat <<'EOF' > tsconfig.base.json
{
  "compilerOptions": {
    "target": "ES2022",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true
  }
}
EOF

# Cấu hình Prettier quy định chuẩn code nhất quán
cat <<'EOF' > .prettierrc
{
  "semi": true,
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100,
  "tabWidth": 2,
  "useTabs": false,
  "arrowParens": "avoid",
  "endOfLine": "lf"
}
EOF

cat <<'EOF' > .prettierignore
node_modules/
dist/
build/
coverage/
.expo/
.pnpm-store/
pnpm-lock.yaml
EOF

# EditorConfig giúp các IDE (VSCode, WebStorm) tự đồng bộ khoảng trắng và thụt dòng
cat <<'EOF' > .editorconfig
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
indent_style = space
indent_size = 2

[*.md]
trim_trailing_whitespace = false
EOF

# Chỉ định phiên bản Node LTS cho NVM
echo "24" > .nvmrc

# Cấu hình bỏ qua khi commit Git
cat <<'EOF' > .gitignore
# Dependencies
node_modules/
.pnpm-store/

# Build outputs
dist/
build/
coverage/
*.tsbuildinfo

# Biến môi trường bí mật
.env
.env.local
.env.*.local
!.env.example

# Logs
logs/
*.log

# IDE & OS
.DS_Store
.idea/
.vscode/

# Mobile (Expo & Android/iOS keys)
.expo/
web-build/
*.jks
*.p8
*.p12
*.key
*.mobileprovision

# Google Apps Script
.clasp.json

# Tạm thời
tmp/
temp/
EOF

# Bỏ qua khi Docker build image
cat <<'EOF' > .dockerignore
node_modules
.pnpm-store
.git
.expo
dist
build
coverage
.env
.env.*
!.env.example
EOF

# Cài đặt công cụ Prettier vào root workspace (-w)
pnpm add -D -w prettier

success "Root Monorepo đã được thiết lập thành công."

# ==============================================================================
# 2. SHARED PACKAGE (@tour/shared) - HỢP ĐỒNG DỮ LIỆU ĐẦY ĐỦ
# ==============================================================================
# Chú thích:
# - Đây là hạt nhân của kiến trúc phân tán. Cả Backend (NestJS), Web (React),
#   Mobile (React Native) và Script giả lập đều import các định nghĩa từ đây.
# - Bao gồm:
#   1. enums.ts: Trạng thái điểm danh, trạng thái Round, vai trò user.
#   2. events.ts: AttendanceCommand (lệnh điểm danh gửi lên) & AppliedEvent (kết quả áp dụng).
#   3. topics.ts: Tên các topic MQTT chuẩn & Shared Subscription ($share/api/...).
#   4. redis-keys.ts: Hàm sinh khóa Redis có Hash Tag {roundId} để chạy Redis Cluster.
#   5. validators.ts: Zod schema để validate dữ liệu đầu vào.
# ==============================================================================

log "[2/8] Đang khởi tạo package cốt lõi @tour/shared..."

mkdir -p packages/shared/src

# package.json của shared kèm thư viện Zod để validate schema
cat <<'EOF' > packages/shared/package.json
{
  "name": "@tour/shared",
  "version": "1.0.0",
  "private": true,
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "scripts": {
    "build": "tsc",
    "dev": "tsc --watch",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "typescript": "^5.8.0"
  }
}
EOF

# tsconfig.json cho shared kế thừa từ tsconfig.base.json
cat <<'EOF' > packages/shared/tsconfig.json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "module": "CommonJS",
    "moduleResolution": "Node",
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"]
}
EOF

# 2.1 Enums chuẩn của hệ thống
cat <<'EOF' > packages/shared/src/enums.ts
export type AttendanceStatus = 'UNMARKED' | 'PRESENT' | 'ABSENT';
export type RoundStatus = 'DRAFT' | 'OPENED' | 'CLOSED';
export type EventResult = 'APPLIED' | 'CONFLICT' | 'REJECTED' | 'DUPLICATE';
export type UserRole = 'ADMIN' | 'GUIDE';
export type EventSource = 'MOBILE' | 'SHEETS' | 'SYSTEM';
EOF

# 2.2 Kiểu dữ liệu Sự kiện điểm danh (theo mục 4.3 trong tài liệu thiết kế)
cat <<'EOF' > packages/shared/src/events.ts
import { AttendanceStatus, EventResult, EventSource } from './enums';

export interface AttendanceCommand {
  eventId: string;                 // UUID v4 do Client sinh (dùng làm Idempotency key chống trùng lặp)
  roundId: string;                 // UUID của Round đang mở
  tripPassengerId: string;         // UUID của hành khách trong chuyến
  type: 'ATTENDANCE_MARKED' | 'ASSIGNMENT_CHANGED';
  baseVersion: number;             // Version dữ liệu mà Client đang nhìn thấy (dùng để phát hiện CONFLICT)
  newAttendanceStatus?: AttendanceStatus;
  newAssignedTripBusId?: string;
  newActualTripBusId?: string | null;
  isOffline: boolean;              // Đánh dấu lệnh phát sinh trong lúc mất mạng
  clientTs: string;                // Thời gian ISO 8601 trên thiết bị
}

export interface AppliedEvent extends AttendanceCommand {
  result: EventResult;             // Kết quả: APPLIED, CONFLICT, REJECTED
  appliedVersion: number | null;   // Version mới nhất được Redis gán (null nếu không áp dụng)
  roundSeq: number;                // Thứ tự tuần tự do Redis INCR cấp cho Round
  source: EventSource;             // Nguồn gốc: MOBILE, SHEETS, SYSTEM
  createdBy: string;               // ID của Hướng dẫn viên thao tác
  serverTs: string;                // Thời gian ghi nhận tại server
}
EOF

# 2.3 Danh mục Topic MQTT (theo mục 4.2 trong tài liệu thiết kế)
cat <<'EOF' > packages/shared/src/topics.ts
export const MqttTopics = {
  // Mobile / Client gửi lệnh điểm danh lên topic này
  commands: (tripId: string, roundId: string) => `tour/${tripId}/round/${roundId}/commands`,

  // Shared Subscription (MQTT 5): Cho phép nhiều bản API cùng lắng nghe và chia tải, mỗi lệnh chỉ 1 bản API nhận
  apiSharedCommands: () => `$share/api/tour/+/round/+/commands`,

  // API phát tán Event đã qua xử lý Redis ra topic này tới tất cả người dùng trong chuyến
  events: (tripId: string, roundId: string) => `tour/${tripId}/round/${roundId}/events`,

  // Thông báo thay đổi trạng thái Round (ROUND_OPENED, ROUND_CLOSED)
  status: (tripId: string, roundId: string) => `tour/${tripId}/round/${roundId}/status`,

  // Kênh thông báo cá nhân cho từng Hướng dẫn viên
  notify: (tripId: string, userId: string) => `tour/${tripId}/notify/${userId}`,
};
EOF

# 2.4 Hàm sinh khóa Redis với Hash Tag {roundId} (theo mục 4.4 trong tài liệu thiết kế)
cat <<'EOF' > packages/shared/src/redis-keys.ts
export const RedisKeys = {
  // Hash: field = tripPassengerId, value = JSON {assignedBus, actualBus, status, version}
  roundState: (roundId: string) => `round:{${roundId}}:state`,

  // Redis Stream: lưu chuỗi Event đã duyệt để ghi lô vào PostgreSQL khi đóng Round
  roundEvents: (roundId: string) => `round:{${roundId}}:events`,

  // Counter: bộ đếm số thứ tự Event trong Round
  roundSeq: (roundId: string) => `round:{${roundId}}:seq`,

  // String + TTL: Khóa chống xử lý trùng lặp lệnh dựa trên eventId (SET NX EX)
  dedupe: (roundId: string, eventId: string) => `round:{${roundId}}:dedupe:${eventId}`,

  // Distributed Lock khi đóng Round (chỉ cho phép 1 bản API thực hiện đóng Round)
  lock: (roundId: string) => `round:{${roundId}}:lock`,
};
EOF

# 2.5 Validation Schema bằng Zod
cat <<'EOF' > packages/shared/src/validators.ts
import { z } from 'zod';

export const AttendanceCommandSchema = z.object({
  eventId: z.string().uuid(),
  roundId: z.string().uuid(),
  tripPassengerId: z.string().uuid(),
  type: z.enum(['ATTENDANCE_MARKED', 'ASSIGNMENT_CHANGED']),
  baseVersion: z.number().int().nonnegative(),
  newAttendanceStatus: z.enum(['UNMARKED', 'PRESENT', 'ABSENT']).optional(),
  newAssignedTripBusId: z.string().uuid().optional(),
  newActualTripBusId: z.string().uuid().nullable().optional(),
  isOffline: z.boolean(),
  clientTs: z.string().datetime(),
});

export type AttendanceCommandInput = z.infer<typeof AttendanceCommandSchema>;
EOF

# 2.6 Export tập trung tại index.ts
cat <<'EOF' > packages/shared/src/index.ts
export * from './enums';
export * from './events';
export * from './topics';
export * from './redis-keys';
export * from './validators';
EOF

success "Package @tour/shared đã được tạo đầy đủ với đầy đủ hợp đồng dữ liệu."

# ==============================================================================
# 3. BACKEND - NESTJS API
# ==============================================================================
# Chú thích:
# - Sử dụng NestJS CLI chính thức để khởi tạo.
# - Thêm dependency @tour/shared, ioredis (kết nối Redis), mqtt (kết nối EMQX).
# - Tự động thiết lập cấu trúc Module tương ứng 14 bảng CSDL và trách nhiệm Coordinator.
# - Cấu hình sẵn HealthController (/api/health/live & /api/health/ready) cho Load Balancer.
# - Tạo Dockerfile phục vụ chạy container cho kịch bản cân bằng tải Nginx.
# ==============================================================================

log "[3/8] Đang khởi tạo NestJS Backend (@tour/api)..."

mkdir -p apps

if [ ! -f apps/api/package.json ]; then
  pnpm dlx @nestjs/cli@latest new api \
    --package-manager pnpm \
    --skip-git \
    --skip-install \
    --directory apps/api
fi

# Cập nhật metadata và dependencies của API
node - "apps/api/package.json" <<'NODE'
const fs = require('fs');
const file = process.argv[2];
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));

pkg.name = '@tour/api';
pkg.dependencies = {
  ...pkg.dependencies,
  '@tour/shared': 'workspace:*',
  '@nestjs/config': '^3.2.2',
  '@nestjs/jwt': '^10.2.0',
  '@nestjs/passport': '^10.0.3',
  'ioredis': '^5.4.1',
  'mqtt': '^5.5.0',
  'zod': '^3.23.8'
};

pkg.scripts = {
  ...pkg.scripts,
  dev: 'nest start --watch',
  typecheck: 'tsc --noEmit'
};

fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
NODE

# Tạo đầy đủ cấu trúc 13 modules nghiệp vụ theo mục 2 của tài liệu thiết kế
mkdir -p apps/api/src/common
mkdir -p apps/api/src/config
mkdir -p apps/api/src/database
mkdir -p apps/api/src/modules/auth
mkdir -p apps/api/src/modules/users
mkdir -p apps/api/src/modules/catalog
mkdir -p apps/api/src/modules/trips
mkdir -p apps/api/src/modules/rounds
mkdir -p apps/api/src/modules/attendance
mkdir -p apps/api/src/modules/round-state
mkdir -p apps/api/src/modules/realtime
mkdir -p apps/api/src/modules/sheets
mkdir -p apps/api/src/modules/backup
mkdir -p apps/api/src/modules/stats
mkdir -p apps/api/src/modules/notifications
mkdir -p apps/api/src/modules/health

# Tạo Health Check Module & Controller phục vụ Nginx và Docker Healthcheck
cat <<'EOF' > apps/api/src/modules/health/health.controller.ts
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get('live')
  live() {
    return { status: 'UP', timestamp: new Date().toISOString() };
  }

  @Get('ready')
  ready() {
    // Sẽ tích hợp kiểm tra kết nối Postgres, Redis, EMQX tại đây
    return { status: 'READY', timestamp: new Date().toISOString() };
  }
}
EOF

cat <<'EOF' > apps/api/src/modules/health/health.module.ts
import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';

@Module({
  controllers: [HealthController],
})
export class HealthModule {}
EOF

# Cập nhật app.module.ts để nạp ConfigModule và HealthModule
cat <<'EOF' > apps/api/src/app.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '../../.env',
    }),
    HealthModule,
  ],
})
export class AppModule {}
EOF

# Thiết lập Global Prefix '/api' và enable CORS trong main.ts
cat <<'EOF' > apps/api/src/main.ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  
  // Toàn bộ REST API đều bắt đầu bằng tiền tố /api
  app.setGlobalPrefix('api');
  app.enableCors();

  const port = process.env.API_PORT || 3000;
  await app.listen(port);
  console.log(`🚀 Tour Coordinator API đang chạy tại: http://localhost:${port}/api`);
}
bootstrap();
EOF

# Tạo Dockerfile phục vụ chạy container cho API (khi cân bằng tải)
cat <<'EOF' > apps/api/Dockerfile
FROM node:22-alpine AS builder
WORKDIR /app
RUN npm install -g pnpm@11
COPY pnpm-lock.yaml* pnpm-workspace.yaml package.json tsconfig.base.json .npmrc ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @tour/shared build
RUN pnpm --filter @tour/api build

FROM node:22-alpine AS runner
WORKDIR /app
RUN npm install -g pnpm@11
COPY --from=builder /app ./
EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]
EOF

success "NestJS Backend đã được tạo và cấu hình hoàn tất."

# ==============================================================================
# 4. ADMIN WEB - REACT + VITE
# ==============================================================================
# Chú thích:
# - ĐÃ SỬA LỖI: Lệnh 'pnpm create vite' nhận đường dẫn thư mục đích là 'apps/admin-web',
#   loại bỏ cờ '--root' không hợp lệ trước đây.
# - Cấu hình sẵn proxy trong vite.config.ts để chuyển tiếp các request /api sang cổng 3000.
# ==============================================================================

log "[4/8] Đang khởi tạo Admin Web (React + Vite + TypeScript)..."

if [ ! -f apps/admin-web/package.json ]; then
  # Lệnh chuẩn xác: pnpm create vite [THƯ_MỤC_ĐÍCH] --template react-ts --no-interactive
  pnpm create vite apps/admin-web --template react-ts --no-interactive
fi

# Cập nhật package.json của Admin Web
node - "apps/admin-web/package.json" <<'NODE'
const fs = require('fs');
const file = process.argv[2];
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));

pkg.name = '@tour/admin-web';
pkg.dependencies = {
  ...pkg.dependencies,
  '@tour/shared': 'workspace:*',
  'react-router-dom': '^6.23.0',
  'axios': '^1.6.8',
  '@tanstack/react-query': '^5.32.0',
  'mqtt': '^5.5.0'
};

pkg.scripts = {
  ...pkg.scripts,
  typecheck: 'tsc -b --pretty false'
};

fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
NODE

# Cấu hình Vite kèm Proxy /api sang backend
cat <<'EOF' > apps/admin-web/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
EOF

mkdir -p apps/admin-web/src/app
mkdir -p apps/admin-web/src/pages
mkdir -p apps/admin-web/src/features
mkdir -p apps/admin-web/src/components
mkdir -p apps/admin-web/src/lib

success "Admin Web đã được khởi tạo thành công."

# ==============================================================================
# 5. MOBILE APP - EXPO REACT NATIVE (TOUR GUIDE APP)
# ==============================================================================
# Chú thích:
# - Khởi tạo bằng create-expo-app với mẫu TypeScript.
# - Dùng cờ '--no-install' để pnpm ở root cài chung, tránh bị xung đột thư viện.
# - Tạo sẵn cấu trúc lưu trữ offline (storage, realtime, outbox) theo thiết kế.
# ==============================================================================

log "[5/8] Đang khởi tạo Mobile Guide App (Expo React Native)..."

if [ ! -f apps/mobile/package.json ]; then
  pnpm dlx create-expo-app@latest apps/mobile \
    --template blank-typescript \
    --no-install
fi

# Cập nhật Mobile package metadata
node - "apps/mobile/package.json" <<'NODE'
const fs = require('fs');
const file = process.argv[2];
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));

pkg.name = '@tour/mobile';
pkg.dependencies = {
  ...pkg.dependencies,
  '@tour/shared': 'workspace:*'
};

pkg.scripts = {
  ...pkg.scripts,
  typecheck: 'tsc --noEmit'
};

fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
NODE

# Tạo cấu trúc thư mục cho Mobile theo mục 1 của tài liệu thiết kế
mkdir -p apps/mobile/src/app
mkdir -p apps/mobile/src/screens
mkdir -p apps/mobile/src/features
mkdir -p apps/mobile/src/storage     # Lưu trữ SQLite (Snapshot, Outbox offline)
mkdir -p apps/mobile/src/realtime    # MQTT client, xử lý version của Event
mkdir -p apps/mobile/src/lib

success "Expo Mobile App đã được khởi tạo thành công."

# ==============================================================================
# 6. HẠ TẦNG DOCKER COMPOSE & CÂN BẰNG TẢI NGINX
# ==============================================================================
# Chú thích:
# - PostgreSQL 16: Bật extension uuid-ossp và pgcrypto.
# - Redis 7: Bật AOF (appendonly yes) và maxmemory-policy noeviction để không bao giờ
#   bị mất State điểm danh của Round đang mở.
# - EMQX 5: Broker MQTT hiệu năng cao, hỗ trợ cả TCP 1883 (API) và WS 8083 (Web/Mobile).
# - Nginx Load Balancer (ĐÃ BỔ SUNG): Cân bằng tải ít kết nối nhất (least_conn) cho API
#   và proxy WebSocket cho MQTT, đáp ứng đúng mục 5 của tài liệu thiết kế.
# ==============================================================================

log "[6/8] Đang thiết lập hạ tầng Docker (PostgreSQL, Redis AOF, EMQX, Nginx)..."

mkdir -p infra/postgres
mkdir -p infra/redis
mkdir -p infra/emqx
mkdir -p infra/nginx

# Khởi tạo PostgreSQL extension
cat <<'EOF' > infra/postgres/init.sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
EOF

# Cấu hình Redis AOF bảo toàn dữ liệu
cat <<'EOF' > infra/redis/redis.conf
appendonly yes
appendfsync everysec

# Không tự động xóa dữ liệu khi đầy RAM để tránh mất State của Round đang mở
maxmemory-policy noeviction
EOF

# Docker Compose môi trường dev chuẩn
cat <<'EOF' > infra/docker-compose.yml
services:
  postgres:
    image: postgres:16-alpine
    container_name: tour_postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: tour
      POSTGRES_PASSWORD: tour
      POSTGRES_DB: tour
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./postgres/init.sql:/docker-entrypoint-initdb.d/init.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U tour -d tour"]
      interval: 5s
      timeout: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    container_name: tour_redis
    restart: unless-stopped
    command:
      - redis-server
      - /usr/local/etc/redis/redis.conf
    ports:
      - "6379:6379"
    volumes:
      - ./redis/redis.conf:/usr/local/etc/redis/redis.conf:ro
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5

  emqx:
    image: emqx/emqx:5.8.0
    container_name: tour_emqx
    restart: unless-stopped
    ports:
      - "1883:1883"     # MQTT TCP (API Backend)
      - "8083:8083"     # MQTT WebSocket (Admin Web & Mobile Guide)
      - "18083:18083"   # Dashboard Quản trị EMQX
    environment:
      EMQX_DASHBOARD__DEFAULT_PASSWORD: "adminpassword"
    volumes:
      - emqx_data:/opt/emqx/data

volumes:
  postgres_data:
  redis_data:
  emqx_data:
EOF

# Docker Compose mở rộng cân bằng tải 2 bản API đằng sau Nginx (mục 5.3 tài liệu thiết kế)
cat <<'EOF' > infra/docker-compose.scale.yml
services:
  api:
    build:
      context: ..
      dockerfile: apps/api/Dockerfile
    env_file: ../.env
    environment:
      DATABASE_URL: postgres://tour:tour@postgres:5432/tour
      REDIS_URL: redis://redis:6379
      MQTT_URL: mqtt://emqx:1883
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    deploy:
      replicas: 2
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3000/api/health/ready"]
      interval: 10s
      timeout: 5s
      retries: 5

  nginx:
    image: nginx:1.27-alpine
    container_name: tour_nginx
    ports:
      - "80:80"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
    depends_on:
      - api
      - emqx
EOF

# Cấu hình Nginx điều phối tải least_conn và proxy WebSocket (mục 5.4 tài liệu thiết kế)
cat <<'EOF' > infra/nginx/nginx.conf
events {
  worker_connections 1024;
}

http {
  upstream api_servers {
    least_conn;
    server api:3000;
  }

  map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
  }

  server {
    listen 80;

    location /api/ {
      proxy_pass http://api_servers;
      proxy_set_header Host $host;
      proxy_set_header X-Real-IP $remote_addr;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      proxy_next_upstream error timeout http_502 http_503;
    }

    # Proxy MQTT qua WebSocket cho Web và Mobile
    location /mqtt {
      proxy_pass http://emqx:8083/mqtt;
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection $connection_upgrade;
      proxy_read_timeout 3600s;
    }
  }
}
EOF

# File cấu hình biến môi trường mẫu chuẩn
cat <<'EOF' > .env.example
# Ứng dụng
NODE_ENV=development
API_PORT=3000

# CSDL PostgreSQL
DATABASE_URL=postgres://tour:tour@localhost:5432/tour

# Redis Cache & Hot State
REDIS_URL=redis://localhost:6379

# MQTT / EMQX Broker
MQTT_URL=mqtt://localhost:1883
MQTT_WS_URL=ws://localhost:8083/mqtt
MQTT_USERNAME=
MQTT_PASSWORD=

# Xác thực JWT
JWT_ACCESS_SECRET=tour_secret_access_key_change_in_production
JWT_REFRESH_SECRET=tour_secret_refresh_key_change_in_production
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=7d

# Tích hợp Google Sheets
SHEETS_WEBHOOK_SECRET=sheets_signing_secret_key_random
APPS_SCRIPT_WEBAPP_URL=https://script.google.com/macros/s/.../exec
EOF

if [ ! -f .env ]; then
  cp .env.example .env
fi

success "Hạ tầng Docker và cân bằng tải Nginx đã được thiết lập hoàn tất."

# ==============================================================================
# 7. GOOGLE APPS SCRIPT & SCRIPT MÔ PHỎNG TẢI
# ==============================================================================

log "[7/8] Đang khởi tạo thư mục Google Sheets integration và Scripts..."

mkdir -p apps-script/src
mkdir -p scripts

# Cấu hình appsscript.json phục vụ clasp
cat <<'EOF' > apps-script/appsscript.json
{
  "timeZone": "Asia/Ho_Chi_Minh",
  "dependencies": {},
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8"
}
EOF

cat <<'EOF' > apps-script/src/config.ts
export const CONFIG = {
  API_URL: 'http://localhost:3000/api',
  WEBHOOK_SECRET: 'sheets_signing_secret_key_random',
};
EOF

# Script mô phỏng tải điểm danh đồng thời (phục vụ task T082 và T086)
cat <<'EOF' > scripts/simulate-clients.ts
/**
 * Giả lập nhiều Tour Guide điểm danh cùng lúc qua MQTT (T082 & T086)
 * Chạy bằng: pnpm ts-node scripts/simulate-clients.ts
 */
console.log('Simulation client script ready for load testing.');
EOF

success "Thư mục integration và test scripts đã được chuẩn bị."

# ==============================================================================
# 8. CI/CD WORKFLOW, CÀI ĐẶT DEPENDENCIES & BUILD BAN ĐẦU
# ==============================================================================

log "[8/8] Cấu hình GitHub Actions CI/CD và cài đặt toàn bộ dependencies..."

mkdir -p .github/workflows

cat <<'EOF' > .github/workflows/ci.yml
name: CI Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main, develop]

jobs:
  quality:
    name: Build & Quality Verification
    runs-on: ubuntu-latest

    steps:
      - name: Checkout mã nguồn
        uses: actions/checkout@v4

      - name: Cài đặt pnpm
        uses: pnpm/action-setup@v4
        with:
          package_json_file: package.json

      - name: Cài đặt Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm

      - name: Cài đặt Dependencies
        run: pnpm install --frozen-lockfile

      - name: Kiểm tra định dạng code (Prettier)
        run: pnpm format:check

      - name: Kiểm tra kiểu dữ liệu (TypeScript Typecheck)
        run: pnpm typecheck

      - name: Xây dựng các packages và apps
        run: pnpm build

      - name: Chạy Unit & Integration Tests
        run: pnpm test
EOF

# Cài đặt toàn bộ dependencies trong monorepo
log "Đang chạy pnpm install để cài đặt và liên kết các package..."
pnpm install

# Build package @tour/shared trước để các app khác có sẵn file .d.ts
log "Đang build gói dùng chung @tour/shared..."
pnpm --filter @tour/shared build

# Hiển thị cây package của workspace
pnpm list --depth -1 -r

# ==============================================================================
# HOÀN TẤT
# ==============================================================================

echo ""
echo -e "${GREEN}==============================================================${NC}"
echo -e "${GREEN}        KHỞI TẠO CODEBASE MONOREPO THÀNH CÔNG RỰC RỠ!         ${NC}"
echo -e "${GREEN}==============================================================${NC}"
echo ""

echo -e "${CYAN}Các lệnh quản lý bạn có thể sử dụng ngay:${NC}"
echo ""
echo "  pnpm dev:infra       Khởi động hạ tầng CSDL (Postgres, Redis, EMQX)"
echo "  pnpm dev:infra:down  Dừng toàn bộ hạ tầng CSDL"
echo "  pnpm dev:scale       Khởi động chế độ cân bằng tải (2 API + Nginx)"
echo "  pnpm dev:api         Khởi động NestJS Backend ở chế độ dev"
echo "  pnpm dev:web         Khởi động Admin Web (React Vite) tại http://localhost:5173"
echo "  pnpm dev:mobile      Khởi động ứng dụng Tour Guide (Expo)"
echo ""
echo "  pnpm build           Xây dựng toàn bộ dự án"
echo "  pnpm typecheck       Kiểm tra lỗi kiểu dữ liệu TypeScript toàn repo"
echo "  pnpm test            Chạy các bài kiểm thử tự động"
echo "  pnpm format          Tự động định dạng lại toàn bộ code bằng Prettier"
echo "  pnpm format:check    Kiểm tra chuẩn định dạng code"
echo ""
echo -e "${YELLOW}Các bước tiếp theo đề xuất:${NC}"
echo "  1. Chạy hạ tầng:                 pnpm dev:infra"
echo "  2. Bật Backend API:              pnpm dev:api"
echo "  3. Bật Web Quản trị:             pnpm dev:web"
echo "  4. Bật Mobile Guide:             pnpm dev:mobile"
echo "  5. Commit mã nguồn và pnpm-lock.yaml lên Git repository"
echo ""
echo -e "${GREEN}Chúc bạn hoàn thành đồ án thật xuất sắc!${NC}"
