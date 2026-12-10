import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const ResetRequestSchema = z.object({ email: z.email() });
export class ResetRequestDto extends createZodDto(ResetRequestSchema) {}
