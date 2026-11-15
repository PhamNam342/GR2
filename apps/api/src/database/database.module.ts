import { Module, Logger } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { CreateRolesAndUsers1730930000000 } from './migrations/1730930000000-CreateRolesAndUsers.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger('DatabaseModule');

        const host = config.get<string>('database.host', 'localhost');
        const port = config.get<number>('database.port', 5432);
        const username = config.get<string>('database.username', 'tour');
        const password = config.get<string>('database.password', 'tour');
        const database = config.get<string>('database.database', 'tour');
        const logging = config.get('database.logging', false);

        logger.log(
          `Connecting to PostgreSQL at ${host}:${port}/${database} as user '${username}'...`,
        );

        return {
          type: 'postgres',
          host,
          port,
          username,
          password,
          database,
          autoLoadEntities: true,
          synchronize: false, // Quản lý cấu trúc bảng hoàn toàn qua migration
          migrations: [CreateRolesAndUsers1730930000000],
          migrationsTableName: 'migrations',
          migrationsRun: true, // Tự động áp dụng các migration mới khi app khởi động
          logging,
          extra: {
            max: config.get<number>('database.maxConnections', 20),
            connectionTimeoutMillis: config.get<number>(
              'database.connectionTimeoutMillis',
              10000,
            ),
          },
        };
      },
    }),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
