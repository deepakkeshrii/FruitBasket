export type WholesaleStatus = 'pending' | 'approved' | 'rejected' | 'suspended' | null;

export interface AuthContext {
  userId: number;
  sessionId: string;
  email: string;
  fullName: string;
  phone: string | null;
  roles: string[];
  permissions: Set<string>;
  isStaff: boolean;
  wholesaleStatus: WholesaleStatus;
}

/** Wholesale pricing/rules apply only to approved wholesale customers. */
export const isApprovedWholesale = (auth: AuthContext | undefined): boolean =>
  !!auth && auth.roles.includes('wholesale_customer') && auth.wholesaleStatus === 'approved';
