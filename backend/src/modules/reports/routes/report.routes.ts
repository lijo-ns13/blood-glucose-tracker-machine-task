import { Router } from 'express';
import { asyncHandler } from '../../../common/utils/asyncHandler';
import { validateRequest } from '../../../common/middleware/validateRequest';
import { authenticate } from '../../auth/middleware/authenticate';
import { ReportController } from '../controllers/report.controller';
import { reportQuerySchema } from '../dto/report.validation';
import { PrismaReportRepository } from '../repositories/report.repository';
import { ReportService } from '../services/report.service';
import { reportCache } from '../services/report-cache.service';

const router = Router();
const repository = new PrismaReportRepository();
const service = new ReportService(repository, reportCache);
const controller = new ReportController(service);

router.get(
  '/',
  authenticate,
  validateRequest(reportQuerySchema),
  asyncHandler((request, response) => controller.getReport(request, response)),
);

export default router;
