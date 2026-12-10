import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const ResetConfirmSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(8),
});
export class ResetConfirmDto extends createZodDto(ResetConfirmSchema) {}
