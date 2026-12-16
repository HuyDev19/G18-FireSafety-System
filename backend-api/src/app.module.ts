import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './common/prisma/prisma.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { EquipmentsModule } from './modules/equipments/equipments.module';
import { FacilitiesModule } from './modules/facilities/facilities.module';
import { PublicModule } from './modules/public/public.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SchedulesModule } from './modules/schedules/schedules.module';
import { InspectionsModule } from './modules/inspections/inspections.module';
import { UsersModule } from './modules/users/users.module';
import { ViolationsModule } from './modules/violations/violations.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.example'],
    }),
    PrismaModule,
    AuditModule,
    AuthModule,
    UsersModule,
    FacilitiesModule,
    EquipmentsModule,
    DocumentsModule,
    SchedulesModule,
    InspectionsModule,
    ViolationsModule,
    ReportsModule,
    PublicModule,
  ],
})
export class AppModule {}

