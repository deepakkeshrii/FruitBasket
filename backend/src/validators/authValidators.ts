import { z } from 'zod';
import { email, gstNumber, optionalText, password, phone, pincode, trimmed } from './common.js';

export const registerSchema = z.object({
  fullName: trimmed(2, 120, 'Full name'),
  email,
  phone,
  password,
});

export const wholesaleRegisterSchema = registerSchema.extend({
  businessName: trimmed(2, 150, 'Business name'),
  businessType: z.enum(['retailer', 'hotel_restaurant', 'caterer', 'distributor', 'juice_bar', 'other'], {
    error: 'Choose a business type.',
  }),
  gstNumber: gstNumber.optional().nullable().or(z.literal('').transform(() => null)),
  businessAddress: trimmed(5, 300, 'Business address'),
  city: trimmed(2, 80, 'City'),
  state: trimmed(2, 80, 'State'),
  pincode,
  expectedMonthlyVolumeKg: z.coerce.number().min(0).max(10_000_000).optional().nullable(),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required.').max(200),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(200),
    newPassword: password,
  })
  .refine((d) => d.currentPassword !== d.newPassword, {
    path: ['newPassword'],
    message: 'New password must be different from the current password.',
  });

export const updateProfileSchema = z.object({
  fullName: trimmed(2, 120, 'Full name'),
  phone,
  alternatePhone: phone.optional().nullable().or(z.literal('').transform(() => null)),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  newsletterOptIn: z.boolean().optional().default(false),
});

export const addressSchema = z.object({
  label: trimmed(1, 40, 'Label').default('Home'),
  fullName: trimmed(2, 120, 'Full name'),
  phone,
  line1: trimmed(3, 200, 'Address line 1'),
  line2: optionalText(200),
  landmark: optionalText(120),
  city: trimmed(2, 80, 'City'),
  state: trimmed(2, 80, 'State'),
  pincode,
  isDefault: z.boolean().optional().default(false),
});

export type AddressInput = z.infer<typeof addressSchema>;
