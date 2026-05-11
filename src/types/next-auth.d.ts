import { UserRole } from "@prisma/client";
import NextAuth from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      email: string;
      name: string;
      role: UserRole;
      avatar?: string;
      organizationId: string | null;
      isSuperAdmin: boolean;
      requirePasswordChange?: boolean;
    };
  }

  interface User {
    id: string;
    email: string;
    name: string;
    role: UserRole;
    avatar?: string;
    organizationId?: string | null;
    isSuperAdmin?: boolean;
    requirePasswordChange?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: UserRole;
    organizationId: string | null;
    isSuperAdmin: boolean;
    requirePasswordChange?: boolean;
  }
}
