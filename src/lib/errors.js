export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const badRequest = (msg, details) => new AppError(400, 'BAD_REQUEST', msg, details);
export const unauthorized = (msg = 'Chưa đăng nhập') => new AppError(401, 'UNAUTHORIZED', msg);
export const forbidden = (msg = 'Không có quyền thực hiện thao tác này') => new AppError(403, 'FORBIDDEN', msg);
export const notFound = (what = 'Bản ghi') => new AppError(404, 'NOT_FOUND', `${what} không tồn tại`);
export const conflict = (msg, details) => new AppError(409, 'CONFLICT', msg, details);
export const unprocessable = (msg, details) => new AppError(422, 'BUSINESS_RULE', msg, details);
