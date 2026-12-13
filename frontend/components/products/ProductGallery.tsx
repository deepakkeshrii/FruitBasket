'use client';

import { useState } from 'react';
import type { ProductImage } from '@/types';

export function ProductGallery({ images, name }: { images: ProductImage[]; name: string }) {
  const list = images.length ? images : [{ id: 0, url: '/images/products/apple-red.svg', altText: name, isPrimary: true }];
  const [active, setActive] = useState(0);
  return (
    <div className="fb-gallery">
      <div className="main">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={list[active].url} alt={list[active].altText || name} width={600} height={600} />
      </div>
      {list.length > 1 && (
        <div className="thumbs">
          {list.map((img, i) => (
            <button key={img.id} type="button" onClick={() => setActive(i)} aria-current={i === active} aria-label={`Show image ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt="" width={76} height={76} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
