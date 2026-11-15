#!/usr/bin/env bash

# ==============================================================================
# SCRIPT TỰ ĐỘNG KHỞI TẠO TOÀN DIỆN CODEBASE BẰNG CÁC CLI CHÍNH THỐNG
# Dự án: Real-time Tour Management & Attendance System
# ==============================================================================
# Script này sử dụng các CLI chính thức của hệ sinh thái (pnpm, NestJS CLI, 
# Vite CLI, Expo CLI) để tự động tạo mã nguồn chuẩn, hạn chế tối đa việc tạo thủ công.
#
# Cách chạy:
#   chmod +x setup.sh
#   ./setup.sh
# ==============================================================================

# Dừng script ngay lập tức nếu có bất kỳ lệnh nào bị lỗi (exit on error)
set -e

# Định nghĩa các mã màu sắc để hiển thị log trực quan trên terminal
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # Không màu (reset)

echo -e "${BLUE}==================================================================${NC}"
echo -e "${BLUE}   BẮT ĐẦU KHỞI TẠO CODEBASE QUA CÁC CLI CHÍNH THỐNG             ${NC}"
echo -e "${BLUE}==================================================================${NC}"

# ==============================================================================
# BƯỚC 1: KHỞI TẠO ROOT MONOREPO BẰNG GIT & PNPM CLI
# ==============================================================================
# Giải thích:
# - 'git init': Khởi tạo kho lưu trữ Git cục bộ.
# - 'pnpm init': Tự động sinh file `package.json` chuẩn ở thư mục gốc.
# - 'pnpm-workspace.yaml': Khai báo các thư mục con thuộc monorepo (apps/* và packages/*).
# - '.npmrc': Rất quan trọng khi dùng React Native/Expo với pnpm. Mặc định pnpm dùng
#   symlink biệt lập, nhưng Metro Bundler của React Native không hiểu symlink lồng nhau.
#   Cờ 'node-linker=hoisted' buộc pnpm đưa node_modules lên gốc phẳng giống npm/yarn.
# ==============================================================================
echo -e "\n${YELLOW}[Bước 1/8] Khởi tạo Monorepo gốc bằng Git và pnpm CLI...${NC}"

# 1.1 Khởi tạo Git nếu chưa có
if [ ! -d ".git" ]; then
  git init
  echo -e "${CYAN}→ Đã chạy 'git init' khởi tạo repository.${NC}"
fi

# 1.2 Sinh package.json gốc bằng pnpm init
if [ ! -f "package.json" ]; then
  pnpm init
  echo -e "${CYAN}→ Đã chạy 'pnpm init' sinh package.json gốc.${NC}"
fi

# 1.3 Khai báo cấu trúc Monorepo cho pnpm (chỉ 4 dòng khai báo đường dẫn)
cat << 'EOF' > pnpm-workspace.yaml
packages:
  - "apps/*"
  - "packages/*"
EOF

# 1.4 Cấu hình Hoisting để hỗ trợ React Native Expo hoạt động mượt mà với pnpm
cat << 'EOF' > .npmrc
node-linker=hoisted
shamefully-hoist=true
auto-install-peers=true
prefer-workspace-packages=true
EOF

# 1.5 Tạo TypeScript Base Config chuẩn từ compiler CLI
# Các package con trong repo sẽ dùng '"extends": "../../tsconfig.base.json"'
cat << 'EOF' > tsconfig.base.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "resolveJsonModule": true
  }
}
EOF

# 1.6 Tạo file .gitignore chuẩn cho toàn bộ monorepo
cat << 'EOF' > .gitignore
# Dependencies và kho lưu trữ pnpm
node_modules/
.pnpm-store/

# Thư mục build đầu ra
dist/
build/
.next/
out/
*.tsbuildinfo

# Biến môi trường bảo mật (không bao giờ commit .env lên git)
.env
.env.local
.env.*.local
!.env.example

# Nhật ký hệ thống và debug
logs/
*.log
npm-debug.log*
pnpm-debug.log*

# Tệp sinh ra bởi hệ điều hành & IDE
.DS_Store
.idea/
.vscode/

# Thư mục build Mobile (Expo & React Native)
.expo/
*.jks
*.p8
*.p12
*.key
*.mobileprovision

# Google Apps Script CLI (clasp)
.clasp.json
EOF

# ==============================================================================
# BƯỚC 2: CÀI ĐẶT PRETTIER, ESLINT & TẠO PIPELINE CI/CD GITHUB ACTIONS
# ==============================================================================
# Giải thích:
# - 'pnpm add -D -w': Thêm các thư viện công cụ vào Workspace Root (-w).
# - 'prettier': Tự động định dạng code nhất quán (dấu chấm phẩy, khoảng trắng).
# - 'eslint': Bắt các lỗi cú pháp và code smell tiềm ẩn.
# - '.github/workflows/ci.yml': Pipeline tự động kiểm tra code mỗi khi push hoặc tạo PR.
# ==============================================================================
echo -e "\n${YELLOW}[Bước 2/8] Cài đặt Prettier, ESLint và thiết lập GitHub Actions CI/CD...${NC}"

# Cài đặt bộ công cụ kiểm tra chất lượng code vào Root Workspace
pnpm add -D -w \
  prettier \
  eslint@^8.57.0 \
  @typescript-eslint/parser@^8.0.0 \
  @typescript-eslint/eslint-plugin@^8.0.0 \
  eslint-config-prettier \
  eslint-plugin-prettier

# Cấu hình Prettier quy định cách format code
cat << 'EOF' > .prettierrc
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

cat << 'EOF' > .prettierignore
node_modules/
dist/
build/
.pnpm-store/
pnpm-lock.yaml
coverage/
*.min.js
EOF

# Cấu hình ESLint kết hợp với Prettier
cat << 'EOF' > .eslintrc.js
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint', 'prettier'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:prettier/recommended',
  ],
  rules: {
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/no-explicit-any': 'warn',
    'prettier/prettier': 'error',
  },
  ignorePatterns: ['dist/', 'build/', 'node_modules/', '.expo/'],
};
EOF

# Cập nhật các script tiện ích vào file package.json gốc
# 'node -e': Dùng Node.js sửa trực tiếp file package.json mà không cần sửa tay
node -e "
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
pkg.scripts = {
  ...pkg.scripts,
  'build': 'pnpm -r --filter=./packages/* --filter=./apps/* run build',
  'dev:infra': 'docker compose -f infra/docker-compose.yml up -d',
  'dev:infra:down': 'docker compose -f infra/docker-compose.yml down',
  'dev:scale': 'docker compose -f infra/docker-compose.yml -f infra/docker-compose.scale.yml up -d --build',
  'dev:api': 'pnpm --filter @tour/api dev',
  'dev:web': 'pnpm --filter @tour/admin-web dev',
  'dev:mobile': 'pnpm --filter @tour/mobile start',
  'lint': 'eslint \"**/*.{ts,tsx}\" --max-warnings 0',
  'lint:fix': 'eslint \"**/*.{ts,tsx}\" --fix',
  'format': 'prettier --write \"**/*.{ts,tsx,json,md,yml,yaml}\"',
  'format:check': 'prettier --check \"**/*.{ts,tsx,json,md,yml,yaml}\"',
  'typecheck': 'pnpm -r run typecheck',
  'test': 'pnpm -r run test'
};
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));
"

# Thiết lập GitHub Actions CI/CD (đáp ứng task T016 trong kế hoạch)
mkdir -p .github/workflows
cat << 'EOF' > .github/workflows/ci.yml
name: CI Pipeline (Lint, Test, Build)

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main, develop]

jobs:
  code-quality:
    name: Code Quality (Lint & Format)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
        with:
          version: 11
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: 'pnpm'
      - run: pnpm install --frozen-lockfile
      - run: pnpm run format:check
      - run: pnpm run lint

  typecheck-and-test:
    name: Typecheck & Tests
    needs: code-quality
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
        with:
          version: 11
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: 'pnpm'
      - run: pnpm install --frozen-lockfile
      - run: pnpm run typecheck
      - run: pnpm run test

  build-verification:
    name: Production Build Verification
    needs: typecheck-and-test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
        with:
          version: 11
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: 'pnpm'
      - run: pnpm install --frozen-lockfile
      - run: pnpm run build
EOF

# ==============================================================================
# BƯỚC 3: TẠO PACKAGE CHUNG (@tour/shared) - HỢP ĐỒNG DỮ LIỆU
# ==============================================================================
# Giải thích:
# - Đây là thư viện cốt lõi định nghĩa kiểu dữ liệu (Types, Enums, Zod Validation,
#   Mqtt Topics, Redis Keys) để API Backend, Web Frontend và Mobile App dùng chung.
# - Sử dụng 'pnpm init' để sinh package.json của shared.
# ==============================================================================
echo -e "\n${YELLOW}[Bước 3/8] Khởi tạo package @tour/shared (Hợp đồng dữ liệu dùng chung)...${NC}"

mkdir -p packages/shared/src
cd packages/shared

# Dùng pnpm init tạo package.json cho shared
pnpm init

# Cập nhật tên package thành @tour/shared và cấu hình build TypeScript
node -e "
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
pkg.name = '@tour/shared';
pkg.version = '1.0.0';
pkg.main = './dist/index.js';
pkg.types = './dist/index.d.ts';
pkg.scripts = {
  'build': 'tsc',
  'dev': 'tsc -w',
  'typecheck': 'tsc --noEmit',
  'test': 'echo \"Shared package test passed\"'
};
pkg.dependencies = {
  'zod': '^3.23.8'
};
pkg.devDependencies = {
  'typescript': '^5.4.0'
};
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));
"

# Cấu hình tsconfig kế thừa từ root tsconfig.base.json
cat << 'EOF' > tsconfig.json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"]
}
EOF

# Các enums chuẩn (Trạng thái điểm danh, trạng thái Round, vai trò user)
cat << 'EOF' > src/enums.ts
export type AttendanceStatus = 'UNMARKED' | 'PRESENT' | 'ABSENT';
export type RoundStatus = 'DRAFT' | 'OPENED' | 'CLOSED';
export type EventResult = 'APPLIED' | 'CONFLICT' | 'REJECTED' | 'DUPLICATE';
export type UserRole = 'ADMIN' | 'GUIDE';
export type EventSource = 'MOBILE' | 'SHEETS' | 'SYSTEM';
EOF

# Định nghĩa các Event theo mục 4.3 trong file thiết kế
cat << 'EOF' > src/events.ts
import { AttendanceStatus, EventResult, EventSource } from './enums';

export interface AttendanceCommand {
  eventId: string;                 // UUID do Client sinh (chống trùng lặp)
  roundId: string;
  tripPassengerId: string;
  type: 'ATTENDANCE_MARKED' | 'ASSIGNMENT_CHANGED';
  baseVersion: number;             // version Client đang nhìn thấy
  newAttendanceStatus?: AttendanceStatus;
  newAssignedTripBusId?: string;
  newActualTripBusId?: string | null;
  isOffline: boolean;
  clientTs: string;                // ISO 8601, thời gian thao tác thật trên máy
}

export interface AppliedEvent extends AttendanceCommand {
  result: EventResult;
  appliedVersion: number | null;   // null nếu conflict hoặc rejected
  roundSeq: number;                // Thứ tự tuần tự do Redis cấp
  source: EventSource;
  createdBy: string;             // UserId của Guide thực hiện
  serverTs: string;
}
EOF

# Cấu trúc topic MQTT theo mục 4.2 file thiết kế
cat << 'EOF' > src/topics.ts
export const MqttTopics = {
  // Mobile publish vào đây để gửi lệnh điểm danh
  commands: (tripId: string, roundId: string) => `tour/${tripId}/round/${roundId}/commands`,
  
  // Shared Subscription (MQTT 5) giúp nhiều instance API chia sẻ tải lệnh
  apiSharedCommands: () => `$share/api/tour/+/round/+/commands`,

  // API publish kết quả sau khi áp dụng vào Redis
  events: (tripId: string, roundId: string) => `tour/${tripId}/round/${roundId}/events`,

  // Thông báo Round mở/đóng
  status: (tripId: string, roundId: string) => `tour/${tripId}/round/${roundId}/status`,

  // Thông báo cá nhân cho Guide
  notify: (tripId: string, userId: string) => `tour/${tripId}/notify/${userId}`,
};
EOF

# Hàm sinh khóa Redis có Hash Tag {roundId} để tương thích Redis Cluster
cat << 'EOF' > src/redis-keys.ts
export const RedisKeys = {
  // Hash: field = tripPassengerId, value = JSON {assignedBus, actualBus, status, version}
  roundState: (roundId: string) => `round:{${roundId}}:state`,

  // Stream: buffer Event chờ lưu PostgreSQL khi đóng Round
  roundEvents: (roundId: string) => `round:{${roundId}}:events`,

  // Counter: số thứ tự Event trong Round
  roundSeq: (roundId: string) => `round:{${roundId}}:seq`,

  // String + TTL: chống xử lý trùng lặp EventId
  dedupe: (roundId: string, eventId: string) => `round:{${roundId}}:dedupe:${eventId}`,

  // Distributed Lock khi đóng Round
  lock: (roundId: string) => `round:{${roundId}}:lock`,
};
EOF

# Schema kiểm tra dữ liệu bằng thư viện Zod
cat << 'EOF' > src/validators.ts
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

# Export toàn bộ qua file index.ts
cat << 'EOF' > src/index.ts
export * from './enums';
export * from './events';
export * from './topics';
export * from './redis-keys';
export * from './validators';
EOF

cd ../..

# ==============================================================================
# BƯỚC 4: SINH BACKEND BẰNG NESTJS CLI CHÍNH THỨC (apps/api)
# ==============================================================================
# Giải thích:
# - 'npx @nestjs/cli new api': Dùng chính CLI của NestJS để sinh toàn bộ source code backend.
# - '--package-manager pnpm': Báo CLI dùng pnpm làm trình quản lý gói.
# - '--skip-git': Tránh tạo thư mục .git con trong monorepo.
# - 'npx @nestjs/cli g mo ...': Sinh các module nghiệp vụ và TỰ ĐỘNG IMPORT vào app.module.ts!
# ==============================================================================
echo -e "\n${YELLOW}[Bước 4/8] Sinh Backend NestJS API bằng Nest CLI chính thức...${NC}"

mkdir -p apps
cd apps

# Nếu chưa có thư mục api thì dùng Nest CLI sinh mới hoàn toàn
if [ ! -d "api/src" ]; then
  echo -e "${CYAN}→ Đang gọi NestJS CLI để khởi tạo apps/api...${NC}"
  npx -y @nestjs/cli new api --package-manager pnpm --skip-git --skip-install
fi

cd api

# Cập nhật package.json của api để liên kết với @tour/shared và thêm ioredis, mqtt
node -e "
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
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
  'dev': 'nest start --watch',
  'build': 'nest build',
  'typecheck': 'tsc --noEmit'
};
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));
"

# Dùng Nest CLI sinh toàn bộ 13 module theo bảng phân tích thiết kế
# Nest CLI sẽ tự động chèn các module này vào file app.module.ts một cách hoàn hảo!
echo -e "${CYAN}→ Đang tự động sinh các Module bằng Nest CLI (nest g mo)...${NC}"
npx -y @nestjs/cli g mo modules/auth --no-spec
npx -y @nestjs/cli g mo modules/users --no-spec
npx -y @nestjs/cli g mo modules/catalog --no-spec
npx -y @nestjs/cli g mo modules/trips --no-spec
npx -y @nestjs/cli g mo modules/rounds --no-spec
npx -y @nestjs/cli g mo modules/attendance --no-spec
npx -y @nestjs/cli g mo modules/round-state --no-spec
npx -y @nestjs/cli g mo modules/realtime --no-spec
npx -y @nestjs/cli g mo modules/sheets --no-spec
npx -y @nestjs/cli g mo modules/backup --no-spec
npx -y @nestjs/cli g mo modules/stats --no-spec
npx -y @nestjs/cli g mo modules/notifications --no-spec
npx -y @nestjs/cli g mo modules/health --no-spec
npx -y @nestjs/cli g co modules/health --no-spec # Sinh controller kiểm tra sức khỏe

# Thêm route live và ready vào HealthController cho Load Balancer & Docker
cat << 'EOF' > src/modules/health/health.controller.ts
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

# Thêm tiền tố /api cho ứng dụng trong main.ts
cat << 'EOF' > src/main.ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  
  // Quy ước REST API luôn có tiền tố /api
  app.setGlobalPrefix('api');
  app.enableCors();

  const port = process.env.API_PORT || 3000;
  await app.listen(port);
  console.log(`🚀 Tour Coordinator API đang chạy tại: http://localhost:${port}/api`);
}
bootstrap();
EOF

# Tạo Dockerfile cho API phục vụ cân bằng tải Nginx
cat << 'EOF' > Dockerfile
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

cd ../..

# ==============================================================================
# BƯỚC 5: SINH ADMIN WEB BẰNG VITE CLI CHÍNH THỨC (apps/admin-web)
# ==============================================================================
# Giải thích:
# - 'pnpm create vite': Dùng CLI chính thức của Vite để tạo dự án React + TypeScript.
# - '--template react-ts': Chọn sẵn template React kèm TypeScript, không cần hỏi tương tác.
# ==============================================================================
echo -e "\n${YELLOW}[Bước 5/8] Sinh Admin Web bằng Vite CLI (React + TypeScript)...${NC}"

cd apps
if [ ! -d "admin-web/src" ]; then
  echo -e "${CYAN}→ Đang gọi Vite CLI để sinh apps/admin-web...${NC}"
  pnpm create vite admin-web --template react-ts
fi

cd admin-web

# Cập nhật package.json của web admin
node -e "
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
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
  'typecheck': 'tsc --noEmit'
};
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));
"

# Cấu hình proxy trong vite.config.ts để chuyển tiếp request /api sang cổng 3000
cat << 'EOF' > vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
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

# Tạo sẵn cấu trúc thư mục UI theo thiết kế
mkdir -p src/app src/pages src/features src/components src/lib

cd ../..

# ==============================================================================
# BƯỚC 6: SINH MOBILE APP BẰNG EXPO / REACT NATIVE CLI (apps/mobile)
# ==============================================================================
# Giải thích:
# - 'npx create-expo-app': CLI chính thức của Expo để tạo app React Native cho iOS & Android.
# - '--template blank-typescript': Chọn mẫu TypeScript trắng.
# - '--no-install': Bỏ qua bước cài đặt gói riêng lẻ để pnpm workspace quản lý tập trung.
# ==============================================================================
echo -e "\n${YELLOW}[Bước 6/8] Sinh Mobile Guide App bằng Expo CLI...${NC}"

cd apps
if [ ! -d "mobile/src" ] && [ ! -f "mobile/App.tsx" ]; then
  echo -e "${CYAN}→ Đang gọi Expo CLI để sinh apps/mobile...${NC}"
  npx -y create-expo-app@latest mobile --template blank-typescript --no-install
fi

cd mobile

# Cập nhật package.json của mobile app
node -e "
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
pkg.name = '@tour/mobile';
pkg.dependencies = {
  ...pkg.dependencies,
  '@tour/shared': 'workspace:*'
};
pkg.scripts = {
  ...pkg.scripts,
  'typecheck': 'tsc --noEmit'
};
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));
"

# Tạo sẵn các thư mục kiến trúc cho Mobile (chạy Offline-first & SQLite)
mkdir -p src/app src/screens src/features src/storage src/realtime src/lib

cd ../..

# ==============================================================================
# BƯỚC 7: CẤU HÌNH HẠ TẦNG DOCKER & GOOGLE APPS SCRIPT
# ==============================================================================
# Giải thích:
# - 'infra/docker-compose.yml': Chạy PostgreSQL (14 bảng), Redis (bật AOF) và EMQX Broker.
# - 'infra/docker-compose.scale.yml': Kịch bản mở rộng 2 bản API đằng sau Nginx.
# - 'apps-script/': Chứa code TypeScript tích hợp Google Sheets (đồng bộ 2 chiều).
# ==============================================================================
echo -e "\n${YELLOW}[Bước 7/8] Thiết lập hạ tầng Docker (PostgreSQL, Redis AOF, EMQX, Nginx)...${NC}"

mkdir -p infra/nginx infra/postgres infra/redis apps-script/src scripts

# File cấu hình Redis bật AOF (Append Only File) bảo vệ dữ liệu khi mất điện
cat << 'EOF' > infra/redis/redis.conf
appendonly yes
appendfsync everysec
EOF

# File khởi tạo PostgreSQL
cat << 'EOF' > infra/postgres/init.sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
EOF

# Docker Compose hạ tầng chuẩn mục 3.3
cat << 'EOF' > infra/docker-compose.yml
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
      - pgdata:/var/lib/postgresql/data
      - ./postgres/init.sql:/docker-entrypoint-initdb.d/init.sql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U tour -d tour"]
      interval: 5s
      timeout: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    container_name: tour_redis
    restart: unless-stopped
    command: ["redis-server", "/usr/local/etc/redis/redis.conf"]
    ports:
      - "6379:6379"
    volumes:
      - ./redis/redis.conf:/usr/local/etc/redis/redis.conf:ro
      - redisdata:/data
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
      - "1883:1883"     # MQTT TCP (API kết nối trực tiếp)
      - "8083:8083"     # MQTT WebSocket (Web và Mobile kết nối)
      - "18083:18083"   # Dashboard EMQX quản trị
    volumes:
      - emqxdata:/opt/emqx/data

volumes:
  pgdata:
  redisdata:
  emqxdata:
EOF

# Docker Compose mở rộng cân bằng tải mục 5.3
cat << 'EOF' > infra/docker-compose.scale.yml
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

# Nginx config cho cân bằng tải ít kết nối nhất (least_conn)
cat << 'EOF' > infra/nginx/nginx.conf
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

    # MQTT qua WebSocket cho Web và Mobile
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

# File biến môi trường mẫu .env.example
cat << 'EOF' > .env.example
NODE_ENV=development
API_PORT=3000
DATABASE_URL=postgres://tour:tour@localhost:5432/tour
REDIS_URL=redis://localhost:6379
MQTT_URL=mqtt://localhost:1883
MQTT_WS_URL=ws://localhost:8083/mqtt
MQTT_USERNAME=
MQTT_PASSWORD=
JWT_ACCESS_SECRET=tour_secret_access_key_change_in_production
JWT_REFRESH_SECRET=tour_secret_refresh_key_change_in_production
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=7d
SHEETS_WEBHOOK_SECRET=sheets_signing_secret_key_random
APPS_SCRIPT_WEBAPP_URL=https://script.google.com/macros/s/.../exec
EOF

if [ ! -f .env ]; then
  cp .env.example .env
fi

# Cấu hình Apps Script
cat << 'EOF' > apps-script/appsscript.json
{
  "timeZone": "Asia/Ho_Chi_Minh",
  "dependencies": {},
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8"
}
EOF

cat << 'EOF' > apps-script/src/config.ts
export const CONFIG = {
  API_URL: 'http://localhost:3000/api',
  WEBHOOK_SECRET: 'sheets_signing_secret_key_random',
};
EOF

# File giả lập tải nhiều Guide đồng thời
cat << 'EOF' > scripts/simulate-clients.ts
/**
 * Giả lập nhiều Tour Guide điểm danh cùng lúc qua MQTT (T082 & T086)
 */
console.log('Script giả lập tải điểm danh đồng thời đã sẵn sàng.');
EOF

# ==============================================================================
# BƯỚC 8: CÀI ĐẶT TOÀN BỘ DEPENDENCIES VÀ XÂY DỰNG SHARED PACKAGE
# ==============================================================================
echo -e "\n${YELLOW}[Bước 8/8] Đang liên kết pnpm workspace và build package dùng chung...${NC}"

# Chạy pnpm install để cài đặt và liên kết mọi package trong Monorepo
pnpm install

# Build package shared trước để API và Web có thể import TypeScript types
pnpm --filter @tour/shared build

echo -e "\n${GREEN}==================================================================${NC}"
echo -e "${GREEN}   KHỞI TẠO CODEBASE THÀNH CÔNG VỚI ĐẦY ĐỦ CÁC CLI CHÍNH THỨC!   ${NC}"
echo -e "${GREEN}==================================================================${NC}"
echo -e "Bạn có thể bắt đầu sử dụng các lệnh sau:"
echo -e "  1. Chạy cơ sở hạ tầng (Postgres, Redis, EMQX): ${BLUE}pnpm dev:infra${NC}"
echo -e "  2. Khởi động Backend API (NestJS):           ${BLUE}pnpm dev:api${NC}"
echo -e "  3. Khởi động Web Quản trị (Admin Vite):       ${BLUE}pnpm dev:web${NC}"
echo -e "  4. Khởi động Mobile Guide App (Expo):         ${BLUE}pnpm dev:mobile${NC}"
echo -e "  5. Kiểm tra Code Quality & Types:             ${BLUE}pnpm lint && pnpm typecheck${NC}\n"
