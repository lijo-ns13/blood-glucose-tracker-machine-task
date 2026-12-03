import { Router } from 'express';
import { asyncHandler } from '../../../common/utils/asyncHandler';
import { validateRequest } from '../../../common/middleware/validateRequest';
import { authenticate } from '../../auth/middleware/authenticate';
import { ReadingController } from '../controllers/reading.controller';
import {
  createReadingSchema,
  deleteReadingSchema,
  updateReadingSchema,
} from '../dto/reading-write.validation';
import { readingListQuerySchema } from '../dto/reading.validation';
import { PrismaReadingRepository } from '../repositories/reading.repository';
import { ReadingService } from '../services/reading.service';
import { reportCache } from '../../reports/services/report-cache.service';

const router = Router();
const repository = new PrismaReadingRepository();
const service = new ReadingService(repository, reportCache);
const controller = new ReadingController(service);

router.use(authenticate);

router.get(
  '/',
  validateRequest(readingListQuerySchema),
  asyncHandler((request, response) => controller.list(request, response)),
);

router.post(
  '/',
  validateRequest(createReadingSchema),
  asyncHandler((request, response) => controller.create(request, response)),
);

router.patch(
  '/:id',
  validateRequest(updateReadingSchema),
  asyncHandler((request, response) => controller.update(request, response)),
);

router.delete(
  '/:id',
  validateRequest(deleteReadingSchema),
  asyncHandler((request, response) => controller.delete(request, response)),
);

export default router;
