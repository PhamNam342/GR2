CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Database cho integration test (apps/api/src/modules/trips/README.md mục 7.2).
-- Chỉ chạy khi volume mới; volume cũ thì tạo tay: createdb -U tour tour_test
CREATE DATABASE tour_test OWNER tour;
