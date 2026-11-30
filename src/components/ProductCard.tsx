import { Link } from 'react-router-dom';
import { GraduationCap, Heart, Images, MapPin, ShoppingBag, SlidersHorizontal, Star } from 'lucide-react';
import type { Product } from '../types';
import { useApp } from '../context/AppContext';
import { SafeImage } from './SafeImage';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { wishlist, toggleWishlist, addToCart } = useApp();
  const isWishlisted = wishlist.includes(product.id);
  const isStudent = product.creatorType === 'STUDENT';

  return (
    <article className="group bg-[#FFFFFF] border border-[#1B3B2F]/12 flex flex-col overflow-hidden transition-all duration-300 hover:border-[#1B3B2F]/35 hover:shadow-[0_14px_30px_-16px_rgba(27,59,47,0.22)]">
      <div className="relative aspect-[4/5] bg-[#F1EFEA] overflow-hidden">
        <Link to={`/product/${product.id}`} className="block w-full h-full">
          <SafeImage
            src={product.images[0]}
            alt={product.imageAlt || product.name}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </Link>

        {/* Wishlist toggle */}
        <button
          type="button"
          onClick={() => toggleWishlist(product.id)}
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          className="absolute top-3 right-3 p-2 bg-[#FFFFFF]/92 text-[#1C2420] hover:text-[#B85A3F] border border-[#1B3B2F]/15 transition-colors"
        >
          <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#B85A3F] text-[#B85A3F]' : ''}`} />
        </button>

        {/* Distinct Creator / Craft Indicator */}
        {isStudent ? (
          <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#1B3B2F] text-[#F8F7F4] border border-[#C8A253]/60 text-[10px] uppercase tracking-[0.14em] font-semibold">
            <GraduationCap className="w-3.5 h-3.5 text-[#C8A253]" />
            <span>Student Creator</span>
          </div>
        ) : product.customizable ? (
          <Link
            to={`/customize?productId=${product.id}`}
            className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#FFFFFF]/95 border border-[#1B3B2F]/20 text-[11px] font-medium text-[#1B3B2F] hover:bg-[#1B3B2F] hover:text-[#F8F7F4] transition-colors"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>AI Customizable</span>
          </Link>
        ) : null}

        {(product.imageGallery?.length || product.images?.length || 1) > 1 && (
          <div className="absolute bottom-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 bg-[#10231C]/82 text-[#F8F7F4] text-[10px] font-medium backdrop-blur-xs pointer-events-none">
            <Images className="w-3 h-3 text-[#C8A253]" />
            <span className="tabular-nums">
              {product.imageGallery?.length || product.images.length}
            </span>
          </div>
        )}
      </div>

      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-[#58635D]">
            <span className="truncate font-medium text-[#B85A3F]">
              {product.category}
            </span>
            <span className="inline-flex items-center gap-1 text-[#1C2420] font-medium shrink-0 tabular-nums">
              <Star className="w-3.5 h-3.5 fill-[#C8A253] text-[#C8A253]" />
              {product.rating.toFixed(1)}
            </span>
          </div>

          <Link to={`/product/${product.id}`} className="block">
            <h3 className="font-serif text-xl text-[#1C2420] leading-snug group-hover:text-[#1B3B2F] transition-colors line-clamp-2">
              {product.name}
            </h3>
          </Link>

          {isStudent ? (
            <div className="text-xs text-[#58635D] space-y-0.5 pt-0.5">
              <p className="font-medium text-[#1B3B2F] truncate">
                {product.studentCreatorName || product.artisanName}
              </p>
              <p className="inline-flex items-center gap-1 truncate text-[11px]">
                <MapPin className="w-3 h-3 text-[#B85A3F] shrink-0" />
                <span className="truncate">{product.studentCollege || 'Mayurbhanj Campus'}</span>
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#58635D] inline-flex items-center gap-1 truncate pt-0.5">
              <MapPin className="w-3 h-3 text-[#B85A3F] shrink-0" />
              <span className="truncate">
                {product.verifiedOriginLocation || `${product.district}, Odisha`}
              </span>
            </p>
          )}
        </div>

        <div className="pt-3 border-t border-[#1B3B2F]/10 flex items-center justify-between gap-3">
          <div>
            <p className="text-lg font-semibold text-[#1C2420] tabular-nums">
              ₹{product.price.toLocaleString('en-IN')}
            </p>
            {isStudent && (
              <p className="text-[10px] text-[#1B3B2F] font-medium">
                100% to student · 0% fee
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              addToCart({
                productId: product.id,
                name: product.name,
                price: product.price,
                image: product.images[0],
                artisanId: product.artisanId,
                artisanName: product.artisanName,
                craftName: product.craftName,
                district: product.district,
                quantity: 1,
                creatorType: product.creatorType,
                studentCreatorId: product.studentCreatorId,
                studentCollege: product.studentCollege,
                selectedColor: product.availableColors[0],
                selectedSize: product.availableSizes[0],
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1B3B2F] text-[#F8F7F4] text-xs font-medium hover:bg-[#B85A3F] transition-colors whitespace-nowrap"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Add to Cart</span>
          </button>
        </div>
      </div>
    </article>
  );
}
