export interface SafeUser {
  id: string;
  name: string;
  email: string;
}

export interface AuthResult {
  user: SafeUser;
  accessToken: string;
}

export interface VerificationDelivery {
  expiresInMinutes: number;
  resendCooldownSeconds: number;
}

export interface RegistrationResult extends VerificationDelivery {
  user: SafeUser;
}
