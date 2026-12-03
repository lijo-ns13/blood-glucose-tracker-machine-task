export interface SafeUserDto {
  id: string;
  name: string;
  email: string;
}

export interface AuthResponseDto {
  user: SafeUserDto;
  accessToken?: string;
}
