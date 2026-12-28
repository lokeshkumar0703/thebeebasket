import { AdvancedImage } from '@cloudinary/react';
import { useEffect, useMemo, useState } from 'react';
import type { Product } from '../catalog';
import { productImage } from '../productImages';

export default function ProductVisual({
  product,
  packSize,
  size = 'card',
}: {
  product: Product;
  packSize: string;
  size?: 'card' | 'large';
}) {
  const image = useMemo(
    () => productImage(product.id, packSize, size === 'large' ? 1000 : 650),
    [product.id, packSize, size],
  );
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [product.id, packSize]);
  if (image && !failed) {
    return (
      <div className={`product-visual product-visual--photo ${size}`}>
        <AdvancedImage
          cldImg={image}
          alt={`${product.name} ${packSize === '1kg' ? '1 kg' : packSize === '500g' ? '500 g' : '250 g'} jar`}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={`product-visual ${product.tone} ${size}`}
      aria-label={`${product.name} package mockup`}
    >
      <div className="jar-shadow" />
      <div className={`mock-jar ${product.tone}`}>
        <div className="jar-cap" />
        <div className="jar-neck" />
        <div className="jar-body">
          <span className="jar-bee">{product.icon}</span>
          <b>THE BEE BASKET</b>
          <small>{product.name.toUpperCase()}</small>
          <i />
          <em>
            FROM THE HIVE
            <br />
            TO YOUR HOME
          </em>
        </div>
        <div className="jar-glint" />
      </div>
      <span className="visual-caption">PACKAGING MOCKUP</span>
    </div>
  );
}
