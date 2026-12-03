import { prisma } from '../../../config/database';
import type { UserEntity } from '../types/user.entity';

export interface AuthRepository {
  findByEmail(email: string): Promise<UserEntity | null>;
  findById(id: string): Promise<UserEntity | null>;
  create(data: { name: string; email: string; password: string }): Promise<UserEntity>;
}

export class PrismaAuthRepository implements AuthRepository {
  async findByEmail(email: string): Promise<UserEntity | null> {
    return prisma.user.findUnique({ where: { email } });
  }

  async findById(id: string): Promise<UserEntity | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  async create(data: { name: string; email: string; password: string }): Promise<UserEntity> {
    return prisma.user.create({ data });
  }
}
