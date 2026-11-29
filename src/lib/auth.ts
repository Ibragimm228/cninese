const ERRORS: Record<string, string> = {
  'this email is taken': 'Эта почта уже используется',
  'invalid credentials': 'Неверные данные для входа',
  'invalid email': 'Введите действующий адрес электронной почты',
  'password must be 8 to 128 characters': 'Пароль: от 8 до 128 символов',
  'name must be 1 to 24 characters': 'Имя: от 1 до 24 символов',
  'too many login attempts; try again later': 'Слишком много попыток. Попробуйте позже',
  'too many requests; try again later': 'Слишком много запросов. Попробуйте позже',
  'invalid or expired reset link': 'Ссылка недействительна или устарела',
  'session expired': 'Сессия истекла. Войдите снова',
}

export const authError = (error: unknown) => (error instanceof Error && ERRORS[error.message]) || 'Сервер недоступен'

export const clipLegacyName = (name: string) => [...name].slice(0, 24).join('')

export function checkPassword(password: string) {
  const size = [...password].length
  if (size < 8 || size > 128) throw new Error('password must be 8 to 128 characters')
}
