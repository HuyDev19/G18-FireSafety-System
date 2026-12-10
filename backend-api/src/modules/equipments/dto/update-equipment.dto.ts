import { PartialType } from '@nestjs/swagger';
import { CreateFacilityEquipmentDto } from './create-equipment.dto';

export class UpdateEquipmentDto extends PartialType(CreateFacilityEquipmentDto) {}
