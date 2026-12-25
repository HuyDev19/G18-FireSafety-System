import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MinioStorageDriver } from '../../common/storage/minio-storage.driver';

describe('GET /api/reports/dashboard-summary', () => {
  it('đăng ký route từ AppModule và yêu cầu đăng nhập', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue({})
      .overrideProvider(MinioStorageDriver).useValue({ onModuleInit: () => undefined })
      .compile();
    const app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    try {
      await app.init();
      await request(app.getHttpServer()).get('/api/reports/dashboard-summary').expect(401);
    } finally {
      await app.close();
    }
  });
});
