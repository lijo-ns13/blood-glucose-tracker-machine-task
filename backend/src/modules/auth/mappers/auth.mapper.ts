import type { SafeUserDto } from '../dto/auth.dto';
import type { UserEntity } from '../types/user.entity';

export function toSafeUserDto(user: UserEntity): SafeUserDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
  };
}
