import { Router } from 'express';
import { asyncHandler } from '../../../common/utils/asyncHandler';
import { validateRequest } from '../../../common/middleware/validateRequest';
import { authenticate } from '../../auth/middleware/authenticate';
import { ReadingController } from '../controllers/reading.controller';
import { readingListQuerySchema } from '../dto/reading.validation';
import { PrismaReadingRepository } from '../repositories/reading.repository';
import { ReadingService } from '../services/reading.service';

const router = Router();
const repository = new PrismaReadingRepository();
const service = new ReadingService(repository);
const controller = new ReadingController(service);

router.get(
  '/',
  authenticate,
  validateRequest(readingListQuerySchema),
  asyncHandler((request, response) => controller.list(request, response)),
);

export default router;
