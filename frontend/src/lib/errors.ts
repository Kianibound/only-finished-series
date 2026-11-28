import { ApiError } from './api-client';

export function authErrorMessage(
  error: unknown,
  mode: 'login' | 'register',
): string {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      return 'این ایمیل قبلاً ثبت شده است.';
    }

    if (error.status === 401) {
      return mode === 'login'
        ? 'ایمیل یا رمز عبور اشتباه است.'
        : 'اطلاعات واردشده معتبر نیست.';
    }

    if (error.status === 429) {
      return 'تعداد تلاش‌ها زیاد است. کمی بعد دوباره تلاش کنید.';
    }

    if (error.status === 400) {
      return 'اطلاعات واردشده معتبر نیست.';
    }
  }

  return 'خطا در ارتباط با سرور. دوباره تلاش کنید.';
}
