import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { LoginUserDto, RegisterUserDto } from './dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { JwtTokenPayload } from './interfaces/jwt-token-payload.interface';
import { envs, NATS_SERVICE } from 'src/config';

export interface PublicUser extends JwtPayload {
  phone: string | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger('AuthService');

  constructor(
    private prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Inject(NATS_SERVICE) private readonly client: ClientProxy,
  ) {}

  signJWT(payload: JwtPayload) {
    return this.jwtService.sign(payload);
  }

  private toPublicUser(user: {
    id: string;
    name: string;
    email: string;
    role: 'USER' | 'ADMIN';
    phone: string | null;
  }): PublicUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
    };
  }

  private buildSession(user: PublicUser) {
    // En el token solo va lo necesario para identificar y autorizar
    const payload: JwtPayload = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
    return { user, token: this.signJWT(payload) };
  }

  private handleError(error: unknown): never {
    if (error instanceof RpcException) throw error;
    this.logger.error(error);
    throw new RpcException({
      status: HttpStatus.BAD_REQUEST,
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }

  async registerUser(registerUserDto: RegisterUserDto) {
    const { name, password, phone } = registerUserDto;
    const email = registerUserDto.email.toLowerCase();
    try {
      const user = await this.prisma.user.findUnique({ where: { email } });
      if (user) {
        throw new RpcException({
          status: HttpStatus.BAD_REQUEST,
          message: 'User already exists',
        });
      }

      const newUser = await this.prisma.user.create({
        data: {
          name,
          email,
          phone,
          password: bcrypt.hashSync(password, 10),
          role: envs.adminEmails.includes(email) ? 'ADMIN' : 'USER',
          lastLogin: new Date(),
        },
      });

      const publicUser = this.toPublicUser(newUser);

      this.client.emit('user.registered', {
        name: publicUser.name,
        email: publicUser.email,
      });

      return this.buildSession(publicUser);
    } catch (error) {
      this.handleError(error);
    }
  }

  async loginUser(loginUserDto: LoginUserDto) {
    const email = loginUserDto.email.toLowerCase();
    try {
      const user = await this.prisma.user.findUnique({ where: { email } });

      if (!user || !bcrypt.compareSync(loginUserDto.password, user.password)) {
        throw new RpcException({
          status: HttpStatus.BAD_REQUEST,
          message: 'Invalid credentials',
        });
      }

      if (!user.isActive) {
        throw new RpcException({
          status: HttpStatus.FORBIDDEN,
          message: 'This account is disabled',
        });
      }

      const updated = await this.prisma.user.update({
        where: { id: user.id },
        data: { lastLogin: new Date() },
      });

      return this.buildSession(this.toPublicUser(updated));
    } catch (error) {
      this.handleError(error);
    }
  }

  verifyToken(token: string) {
    try {
      const { sub, iat, exp, ...user } =
        this.jwtService.verify<JwtTokenPayload>(token, {
          secret: envs.jwtSecret,
        });
      return {
        user,
        token: this.signJWT(user),
      };
    } catch {
      throw new RpcException({
        status: HttpStatus.UNAUTHORIZED,
        message: 'Invalid Token',
      });
    }
  }

  async getProfile(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        isActive: true,
        lastLogin: true,
        createdAt: true,
      },
    });
    if (!user) {
      throw new RpcException({
        status: HttpStatus.NOT_FOUND,
        message: 'User not found',
      });
    }
    return user;
  }
}
