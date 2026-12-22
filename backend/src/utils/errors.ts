/**
 * error ที่ตั้งใจส่งให้ผู้ใช้เห็น message ต้องเป็นภาษาไทยที่แสดงในหน้าเว็บได้ และห้ามมีข้อมูลภายใน
 * error อื่นทุกชนิดจะกลายเป็น 500 พร้อมข้อความกลาง (ดู middlewares/errorHandler.ts)
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }

  static badRequest(message = 'ข้อมูลที่ส่งมาไม่ถูกต้อง', code = 'BAD_REQUEST') {
    return new AppError(400, code, message);
  }
  static unauthorized(message = 'กรุณาเข้าสู่ระบบ', code = 'UNAUTHORIZED') {
    return new AppError(401, code, message);
  }
  static forbidden(message = 'คุณไม่มีสิทธิ์ทำรายการนี้', code = 'FORBIDDEN') {
    return new AppError(403, code, message);
  }
  static notFound(message = 'ไม่พบข้อมูลที่ต้องการ', code = 'NOT_FOUND') {
    return new AppError(404, code, message);
  }
  static conflict(message: string, code = 'CONFLICT') {
    return new AppError(409, code, message);
  }
  static unavailable(message = 'ระบบไม่พร้อมใช้งานชั่วคราว กรุณาลองใหม่ภายหลัง', code = 'SERVICE_UNAVAILABLE') {
    return new AppError(503, code, message);
  }
}
