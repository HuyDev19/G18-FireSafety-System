import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateIncidentDto } from './dto/create-incident.dto';

const VALID_UUID = '11111111-1111-4111-8111-111111111111';
const URL_ERROR_MSG = 'Mỗi đường dẫn ảnh phải là URL http hoặc https hợp lệ';

async function validatePayload(extra: Record<string, unknown> = {}) {
  const dto = plainToInstance(CreateIncidentDto, {
    facilityId: VALID_UUID,
    description: 'Chập bảng điện khu vực kho tầng 1',
    ...extra,
  });
  return validate(dto);
}

describe('CreateIncidentDto - kiểm tra imageUrls (@IsUrl)', () => {
  it('chấp nhận URL http và https hợp lệ', async () => {
    const errors = await validatePayload({
      imageUrls: ['https://a.com/x.jpg', 'http://b.com/y.png'],
    });
    expect(errors).toHaveLength(0);
  });

  it('chấp nhận mảng rỗng hoặc không truyền imageUrls', async () => {
    expect(await validatePayload({ imageUrls: [] })).toHaveLength(0);
    expect(await validatePayload()).toHaveLength(0);
  });

  it.each([
    'javascript:alert(1)',
    'ftp://a.com/x',
    'file:///etc/passwd',
    'abc',
    '',
  ])('từ chối đường dẫn ảnh không hợp lệ: %s', async (badUrl) => {
    const errors = await validatePayload({ imageUrls: [badUrl] });
    const imgError = errors.find((e) => e.property === 'imageUrls');

    expect(imgError).toBeDefined();
    expect(Object.values(imgError?.constraints ?? {})).toContain(URL_ERROR_MSG);
  });

  it('vẫn giữ nguyên ràng buộc tối đa 10 ảnh (@ArrayMaxSize)', async () => {
    const elevenUrls = Array.from(
      { length: 11 },
      (_, idx) => `https://a.com/${idx}.jpg`,
    );
    const errors = await validatePayload({ imageUrls: elevenUrls });
    const imgError = errors.find((e) => e.property === 'imageUrls');

    expect(imgError).toBeDefined();
    expect(Object.values(imgError?.constraints ?? {})).toContain(
      'imageUrls tối đa 10 ảnh',
    );
  });
});
