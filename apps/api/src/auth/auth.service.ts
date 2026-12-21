import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';
import type { AuthResponse, AuthUser } from '@krikbuzz/shared-types';
import type { LoginInput, SignupInput } from '@krikbuzz/validation';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly redis: RedisService,
  ) {}

  async signup(input: SignupInput, clientIp: string): Promise<AuthResponse> {
    const rl = await this.redis.checkSlidingWindowRateLimit(
      `rl:signup:${clientIp}`,
      15,
      60_000,
    );
    if (!rl.allowed) {
      throw new HttpException(
        'Too many signup attempts. Please try again shortly.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, 12);

    // Security invariant: signup ALWAYS assigns the "fan" role regardless of any extra fields.
    const created = await this.prisma.user.create({
      data: {
        email,
        name: input.name.trim(),
        passwordHash,
        role: UserRole.fan,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });

    const user: AuthUser = {
      id: created.id,
      email: created.email,
      name: created.name,
      role: created.role,
    };
    return this.buildAuthResponse(user);
  }

  async login(input: LoginInput, clientIp: string): Promise<AuthResponse> {
    const email = input.email.trim().toLowerCase();
    const rl = await this.redis.checkSlidingWindowRateLimit(
      `rl:login:${clientIp}:${email}`,
      10,
      60_000,
    );
    if (!rl.allowed) {
      throw new HttpException(
        'Too many login attempts. Please wait a minute and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const record = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
      },
    });

    if (!record) {
      // Constant-ish timing mitigation
      await bcrypt.compare(input.password, '$2a$12$invalidhashplaceholdervalue00000000000000000000000000');
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await bcrypt.compare(input.password, record.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const user: AuthUser = {
      id: record.id,
      email: record.email,
      name: record.name,
      role: record.role,
    };
    return this.buildAuthResponse(user);
  }

  private buildAuthResponse(user: AuthUser): AuthResponse {
    const token = this.jwt.sign({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });
    return { token, user };
  }
}
