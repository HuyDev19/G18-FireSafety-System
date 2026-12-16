import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { QueryPublicFacilitiesDto } from './dto/query-public-facilities.dto';
import { VerifyPc03QueryDto } from './dto/verify-pc03.dto';
import { PublicRateLimitGuard } from './public-rate-limit.guard';
import { PublicService } from './public.service';

@ApiTags('Public Portal & PC03 Verification (FR-16)')
@Public()
@UseGuards(PublicRateLimitGuard)
@Controller('public')
export class PublicController {
  constructor(private readonly publicService: PublicService) {}

  @Get('inspections/verify')
  @ApiOperation({
    summary: 'Xác thực công khai mã QR / SHA-256 của Biên bản kiểm tra PC03',
    description:
      'Không cần đăng nhập (Rate limit 30 req/phút/IP). Đối chiếu pdfHash với biên bản PC03 đã APPROVED trên CSDL và kiểm tra toàn vẹn dữ liệu.',
  })
  @ApiResponse({
    status: 200,
    description: 'Trả về kết quả xác thực hợp lệ (valid=true) hoặc không hợp lệ/giả mạo (valid=false)',
  })
  @ApiResponse({ status: 400, description: 'Thiếu tham số pdfHash' })
  @ApiResponse({ status: 429, description: 'Vượt quá giới hạn 30 yêu cầu/phút/IP' })
  verifyPc03(@Query() query: VerifyPc03QueryDto) {
    return this.publicService.verifyPc03ByHash(query.pdfHash);
  }

  @Get('facilities')
  @ApiOperation({
    summary: 'Tra cứu công khai cơ sở an toàn PCCC (FR-16)',
    description:
      'Không cần đăng nhập (Rate limit 30 req/phút/IP). Chỉ trả về thông tin công khai và trạng thái tuân thủ, ẩn tuyệt đối PII chủ cơ sở và tài liệu nội bộ.',
  })
  @ApiResponse({ status: 200, description: 'Tra cứu danh sách cơ sở công khai thành công' })
  @ApiResponse({ status: 429, description: 'Vượt quá giới hạn 30 yêu cầu/phút/IP' })
  findFacilities(@Query() query: QueryPublicFacilitiesDto) {
    return this.publicService.findFacilities(query);
  }

  @Get('facilities/:id')
  @ApiOperation({
    summary: 'Xem chi tiết công khai một cơ sở PCCC (FR-16)',
    description:
      'Không cần đăng nhập (Rate limit 30 req/phút/IP). Ẩn toàn bộ SĐT, email, tên chủ cơ sở và tài liệu mật.',
  })
  @ApiResponse({ status: 200, description: 'Lấy thông tin cơ sở công khai thành công' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy cơ sở công khai' })
  @ApiResponse({ status: 429, description: 'Vượt quá giới hạn 30 yêu cầu/phút/IP' })
  findFacilityById(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.publicService.findFacilityById(id);
  }
}
