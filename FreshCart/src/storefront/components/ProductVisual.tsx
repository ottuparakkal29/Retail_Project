import { useState } from 'react';
import { Leaf } from 'lucide-react';
import { Product } from '../types/store';

interface ProductVisualProps {
  product: Product;
  className?: string;
}

export function ProductVisual({ product, className = '' }: ProductVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (product.imageUrl && !imgFailed) {
    return (
      <img
        src={product.imageUrl}
        alt={`${product.name} from FreshCart`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#F0FDF4] via-[#ECFDF5] to-[#E5F4EA] p-4 text-center">
      <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#15803D] shadow-sm">
        <Leaf className="h-5 w-5" aria-hidden="true" />
      </div>
      <span className="text-sm font-semibold text-[#14532D]">{product.name}</span>
    </div>
  );
}
