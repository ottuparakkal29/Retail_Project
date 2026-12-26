import { useState } from 'react';
import { Leaf } from 'lucide-react';
import { IllustrationKey, Product } from '../types/store';

interface ProductVisualProps {
  product: Product;
  className?: string;
}

function EditorialIllustration({ kind }: { kind: IllustrationKey }) {
  if (kind === 'a2-milk') {
    return (
      <div className="relative h-full w-full overflow-hidden bg-gradient-to-br from-[#F4F8F4] via-[#FAFAF7] to-[#EBF3EC]">
        <svg
          viewBox="0 0 400 300"
          className="h-full w-full"
          role="img"
          aria-label="Minimalist glass bottle of Fresh A2 Cow Milk"
        >
          {/* Soft morning table surface */}
          <rect x="0" y="218" width="400" height="82" fill="#ECEAE3" />
          <line x1="0" y1="218" x2="400" y2="218" stroke="#DDD9CF" strokeWidth="1" />
          {/* Soft window light beams */}
          <polygon points="0,0 165,0 85,218 0,218" fill="#FFFFFF" opacity="0.45" />
          {/* Subtle shadow */}
          <ellipse cx="195" cy="232" rx="74" ry="12" fill="#1F2937" opacity="0.09" />
          <ellipse cx="268" cy="236" rx="34" ry="7" fill="#1F2937" opacity="0.07" />
          {/* Botanical leaf sprig behind bottle */}
          <path
            d="M118 220 C115 170 132 135 160 112"
            fill="none"
            stroke="#3F6A4A"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M132 175 C106 168 96 150 100 136 C118 136 132 152 132 175 Z"
            fill="#8FB696"
          />
          <path
            d="M142 150 C122 138 118 120 124 106 C142 110 150 130 142 150 Z"
            fill="#6E9A78"
          />
          {/* Main glass milk bottle */}
          <path
            d="M174 86 L216 86 L216 112 C216 126 232 136 232 156 L232 222 C232 230 225 234 216 234 L174 234 C165 234 158 230 158 222 L158 156 C158 136 174 126 174 112 Z"
            fill="#FFFFFF"
            stroke="#D6DDD8"
            strokeWidth="2"
          />
          {/* Milk fill inside */}
          <path
            d="M161 154 C161 140 175 130 177 118 L213 118 C215 130 229 140 229 154 L229 221 C229 227 223 231 215 231 L175 231 C167 231 161 227 161 221 Z"
            fill="#FDFBF5"
          />
          {/* Cream line highlight */}
          <path
            d="M168 158 L168 218"
            stroke="#FFFFFF"
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.85"
          />
          {/* Minimal kraft label band */}
          <rect
            x="164"
            y="168"
            width="62"
            height="38"
            rx="4"
            fill="#ECFDF5"
            stroke="#BBF7D0"
            strokeWidth="1"
          />
          <text
            x="195"
            y="185"
            textAnchor="middle"
            fontSize="10"
            fontWeight="700"
            fill="#14532D"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            A2 MILK
          </text>
          <text
            x="195"
            y="198"
            textAnchor="middle"
            fontSize="7"
            fill="#15803D"
            fontFamily="Plus Jakarta Sans, sans-serif"
            letterSpacing="0.8"
          >
            FARM FRESH
          </text>
          {/* Bottle cap */}
          <rect x="171" y="72" width="48" height="16" rx="4" fill="#15803D" />
          <line x1="176" y1="76" x2="214" y2="76" stroke="#22C55E" strokeWidth="1.5" opacity="0.5" />
          {/* Small tumbler glass of milk beside it */}
          <path
            d="M244 184 L292 184 L286 232 C285 236 281 238 276 238 L260 238 C255 238 251 236 250 232 Z"
            fill="#FFFFFF"
            fillOpacity="0.8"
            stroke="#D6DDD8"
            strokeWidth="1.8"
          />
          <path
            d="M247 196 L289 196 L284 231 C283 234 280 235 276 235 L260 235 C256 235 253 234 252 231 Z"
            fill="#FAF7EE"
          />
          <ellipse cx="268" cy="196" rx="21" ry="4" fill="#FFFFFF" stroke="#ECE8DC" strokeWidth="1" />
        </svg>
      </div>
    );
  }

  if (kind === 'okra') {
    return (
      <div className="relative h-full w-full overflow-hidden bg-gradient-to-br from-[#F2F9F3] via-[#FAFBF8] to-[#E8F3E9]">
        <svg
          viewBox="0 0 400 300"
          className="h-full w-full"
          role="img"
          aria-label="Illustration of fresh green tender okra pods on pale linen"
        >
          {/* Soft stone board */}
          <rect x="0" y="210" width="400" height="90" fill="#ECEBE4" />
          <rect x="44" y="198" width="312" height="32" rx="8" fill="#F8F7F2" stroke="#DFDDD4" strokeWidth="1" />
          <ellipse cx="200" cy="212" rx="115" ry="14" fill="#14532D" opacity="0.08" />

          {/* Back okra pod */}
          <g transform="rotate(-14 195 162)">
            <path
              d="M90 156 C135 140 245 140 318 158 C265 178 145 182 90 166 Z"
              fill="#2E7D32"
            />
            <path
              d="M110 154 C165 146 245 146 300 158"
              fill="none"
              stroke="#55A65A"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path d="M88 154 L94 167 L80 166 L76 156 Z" fill="#1F5E24" />
          </g>

          {/* Middle okra pod */}
          <g transform="rotate(6 205 180)">
            <path
              d="M84 168 C142 154 252 156 326 176 C264 196 144 194 84 180 Z"
              fill="#1E6B36"
            />
            <path
              d="M106 168 C168 161 252 163 308 176"
              fill="none"
              stroke="#4CA864"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M110 177 C168 179 235 181 286 178"
              fill="none"
              stroke="#14532D"
              strokeWidth="1.5"
              opacity="0.4"
            />
            <path d="M82 167 L90 182 L73 180 L70 169 Z" fill="#165229" />
          </g>

          {/* Front okra pod */}
          <g transform="rotate(-4 196 196)">
            <path
              d="M96 190 C152 174 260 174 328 190 C272 212 156 216 96 202 Z"
              fill="#2F8546"
            />
            <path
              d="M118 188 C176 180 250 180 310 190"
              fill="none"
              stroke="#74C687"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path d="M94 189 L102 204 L85 202 L82 191 Z" fill="#1C5A2D" />
            {/* Tiny dew drops */}
            <circle cx="176" cy="187" r="2.6" fill="#FFFFFF" opacity="0.7" />
            <circle cx="228" cy="189" r="2" fill="#FFFFFF" opacity="0.65" />
          </g>

          {/* Two crisp cross-section okra stars */}
          <g transform="translate(278,128)">
            <circle cx="0" cy="0" r="19" fill="#15803D" />
            <circle cx="0" cy="0" r="15" fill="#DCFCE7" />
            {[0, 72, 144, 216, 288].map((deg) => (
              <ellipse
                key={deg}
                cx="0"
                cy="-7"
                rx="3.4"
                ry="5"
                fill="#4ADE80"
                opacity="0.65"
                transform={`rotate(${deg})`}
              />
            ))}
            {[0, 72, 144, 216, 288].map((deg) => (
              <circle
                key={`s-${deg}`}
                cx="0"
                cy="-7"
                r="1.7"
                fill="#F0FDF4"
                transform={`rotate(${deg})`}
              />
            ))}
          </g>
        </svg>
      </div>
    );
  }

  // Stone-Ground Appam Batter
  return (
    <div className="relative h-full w-full overflow-hidden bg-gradient-to-br from-[#F7F6F0] via-[#FCFBF7] to-[#EEF4EE]">
      <svg
        viewBox="0 0 400 300"
        className="h-full w-full"
        role="img"
        aria-label="Illustration of fresh stone-ground Appam batter in a ceramic bowl"
      >
        <rect x="0" y="212" width="400" height="88" fill="#EAE6DC" />
        <line x1="0" y1="212" x2="400" y2="212" stroke="#DCD6C8" strokeWidth="1" />
        <ellipse cx="196" cy="236" rx="108" ry="15" fill="#1F2937" opacity="0.09" />

        {/* Fresh coconut half beside bowl */}
        <g transform="translate(292,188)">
          <path d="M-36 0 A36 32 0 1 0 36 0 Z" fill="#6D4C3D" />
          <ellipse cx="0" cy="0" rx="36" ry="12" fill="#8C6756" />
          <ellipse cx="0" cy="0" rx="30" ry="9" fill="#FFFFFF" />
          <ellipse cx="0" cy="0" rx="18" ry="5" fill="#F1EFEA" />
        </g>

        {/* Ceramic batter bowl */}
        <path
          d="M96 146 C96 212 132 238 196 238 C260 238 296 212 296 146 Z"
          fill="#E5E1D8"
          stroke="#CFC9BC"
          strokeWidth="1.5"
        />
        <path
          d="M112 178 C128 214 156 228 196 228"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="3.5"
          strokeLinecap="round"
          opacity="0.6"
        />
        {/* Subtle stoneware stripe */}
        <path
          d="M101 164 C132 182 260 182 291 164"
          fill="none"
          stroke="#15803D"
          strokeWidth="3"
          opacity="0.28"
        />

        {/* Rim & creamy fermented batter surface */}
        <ellipse cx="196" cy="146" rx="100" ry="26" fill="#F4F1E8" stroke="#CFC9BC" strokeWidth="1.5" />
        <ellipse cx="196" cy="148" rx="91" ry="21" fill="#FFFDF7" />
        {/* Tiny natural fermentation bubbles */}
        <circle cx="152" cy="146" r="3" fill="#EAE6DC" />
        <circle cx="174" cy="155" r="2" fill="#EAE6DC" />
        <circle cx="222" cy="142" r="2.6" fill="#EAE6DC" />
        <circle cx="242" cy="153" r="1.8" fill="#EAE6DC" />
        <circle cx="198" cy="139" r="2.2" fill="#EAE6DC" />
        <circle cx="206" cy="158" r="1.6" fill="#EAE6DC" />

        {/* Wooden ladle resting in bowl */}
        <path
          d="M212 148 L266 76"
          stroke="#A87F54"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path
          d="M214 146 L262 80"
          stroke="#C7A074"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.7"
        />
        <ellipse cx="200" cy="150" rx="22" ry="9" fill="#9A7248" />
        <ellipse cx="199" cy="149" rx="18" ry="6" fill="#FFFDF7" opacity="0.92" />

        {/* Subtle botanical leaf accent */}
        <path
          d="M84 218 C64 202 58 182 68 164 C84 176 92 196 84 218 Z"
          fill="#6E9A78"
        />
        <path
          d="M90 220 C98 198 112 184 128 178 C124 198 110 214 90 220 Z"
          fill="#8FB696"
        />
      </svg>
    </div>
  );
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

  if (product.illustrationKey && !imgFailed) {
    return <EditorialIllustration kind={product.illustrationKey} />;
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
