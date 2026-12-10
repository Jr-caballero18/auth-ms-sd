# auth-ms · EventPass

Microservicio de **autenticación**: registro, login y verificación de JWT. Las contraseñas se guardan con **bcrypt**.

- NestJS 11 · transporte **NATS**
- Prisma 6 + **MongoDB** (replica set, ver `docker-compose.yml`)

## Cambios en el modelo `User` (columnas nuevas)

| Columna | Tipo | Para qué |
|---|---|---|
| `role` | enum `Role` (USER / ADMIN) | USER compra boletos; ADMIN administra eventos y órdenes. Va dentro del JWT |
| `phone` | String? | Teléfono de contacto (opcional, validado como número MX) |
| `isActive` | Boolean (default true) | Permite desactivar cuentas sin borrarlas; una cuenta inactiva no puede iniciar sesión |
| `lastLogin` | DateTime? | Se actualiza en cada inicio de sesión |

Los correos listados en `ADMIN_EMAILS` se registran automáticamente como **ADMIN**.

## Patrones NATS

| Patrón | Tipo | Qué hace |
|---|---|---|
| `auth.register.user` | MessagePattern | Registra y regresa `{ user, token }`. Emite `user.registered` |
| `auth.login.user` | MessagePattern | Login, actualiza `lastLogin` |
| `auth.verify.user` | MessagePattern | Verifica el token y regresa uno renovado |
| `auth.profile.user` | MessagePattern | Perfil completo (incluye las columnas nuevas) |
| `user.registered` | **emite** | Lo escucha `notifications-ms` para el correo de bienvenida |

## Instalación

```bash
npm install
cp .env.template .env
docker compose up -d          # MongoDB con replica set
npx prisma generate           # en Mongo no hay migraciones: el schema se aplica solo
npx prisma db push            # crea el índice único de email
npm run start:dev
```
