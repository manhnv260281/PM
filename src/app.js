import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from './lib/errors.js';
import { authenticate } from './lib/auth.js';
import authRoutes from './routes/auth.js';
import masterRoutes from './routes/master.js';
import quotationRoutes from './routes/quotations.js';
import contractRoutes from './routes/contracts.js';
import projectRoutes from './routes/projects.js';
import taskRoutes from './routes/tasks.js';
import resourceRoutes from './routes/resources.js';
import forecastRoutes from './routes/forecasts.js';
import budgetRoutes from './routes/budgets.js';
import transactionRoutes from './routes/transactions.js';
import reportRoutes from './routes/reports.js';

const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes);

  const api = express.Router();
  api.use(authenticate);
  api.use('/master', masterRoutes);
  api.use('/quotations', quotationRoutes);
  api.use('/contracts', contractRoutes);
  api.use('/projects', projectRoutes);
  api.use('/', taskRoutes);
  api.use('/', resourceRoutes);
  api.use('/', forecastRoutes);
  api.use('/', budgetRoutes);
  api.use('/', transactionRoutes);
  api.use('/reports', reportRoutes);
  app.use('/api', api);

  app.use('/api', (_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'API không tồn tại')));
  app.use(express.static(PUBLIC_DIR));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'BAD_JSON', message: 'JSON không hợp lệ' } });
    }
    // Lỗi ràng buộc PostgreSQL
    if (err.code === '23505') return res.status(409).json({ error: { code: 'DUPLICATE', message: 'Dữ liệu bị trùng: ' + (err.detail || err.constraint) } });
    if (err.code === '23503') return res.status(409).json({ error: { code: 'FK_VIOLATION', message: 'Dữ liệu đang được tham chiếu hoặc tham chiếu không tồn tại: ' + (err.detail || err.constraint) } });
    if (err.code === '23514') return res.status(422).json({ error: { code: 'CHECK_VIOLATION', message: 'Vi phạm ràng buộc dữ liệu: ' + err.constraint } });
    if (err.code === '22P02' || err.code === '22007' || err.code === '22008') return res.status(400).json({ error: { code: 'BAD_VALUE', message: 'Giá trị không hợp lệ' } });
    console.error(err);
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Lỗi hệ thống' } });
  });
  return app;
}
