import { Role } from '../enums/role.enum';

export interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
  merchantId: string;
  storeId: string | null;
}

export class AuthUser {
  id: string;
  email: string;
  role: Role;
  merchantId: string;
  storeId: string | null;
}
