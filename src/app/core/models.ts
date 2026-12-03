export type Method = 'TOTP' | 'TOTP_SETUP' | 'EMAIL_OTP';

export interface Tokens {
  status: 'AUTHENTICATED';
  accessToken: string;
  idToken: string;
  refreshToken?: string;
  expiresIn: number;
  tokenType: string;
}

export interface ChooseMethodResponse {
  status: 'CHOOSE_METHOD';
  methods: Method[];
  session: string;
  loginId: string;
}

export interface NewPasswordResponse {
  status: 'NEW_PASSWORD_REQUIRED';
  session: string;
}

export type LoginResponse = ChooseMethodResponse | NewPasswordResponse;

export interface OtpSentResponse {
  status: 'OTP_SENT';
  session: string;
  delivery?: string;
  destination?: string;
}

export interface TotpSetupStart {
  secretCode: string;
  otpauthUri: string;
  session: string;
}

export interface AttendanceRecord {
  date: string;
  signInAt: string;
  markedAt: string;
}

export interface HistoryResponse {
  items: AttendanceRecord[];
}

/** What the UI keeps between the password step and the second factor. */
export interface PendingLogin {
  username: string;
  session: string;
  loginId?: string;
  methods: Method[];
  /** Filled in once the user chose email OTP and a code was sent. */
  otpSession?: string;
  destination?: string;
}
