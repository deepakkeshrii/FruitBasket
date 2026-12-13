'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AdminPageHead } from '@/components/admin/AdminShell';
import { ProductForm } from '@/components/admin/ProductForm';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';

export default function NewProductPage() {
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <AdminPageHead
        title="Add product"
        description="After saving you can add photos and, for orchard fruit, wholesale prices."
        actions={
          <Link href="/admin/products" className="btn btn-outline-secondary">
            <Icon name="back" size={18} /> All products
          </Link>
        }
      />
      <ProductForm
        onSaved={(p) => {
          toast(`${p.name} created.`);
          router.push(`/admin/products/${p.id}`);
        }}
        onCancel={() => router.push('/admin/products')}
      />
    </>
  );
}
