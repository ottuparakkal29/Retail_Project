'use dom';

import type { DOMProps } from 'expo/dom';

import StoreGate from './StoreGate';
import './index.css';

// A link, because the development server drops web-font imports from CSS files.
const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';

interface StorefrontDomProps {
  dom?: DOMProps;
  /** Native-side router navigation, e.g. navigate('/delivery'). */
  navigate?: (path: string) => void;
}

// Renders the FreshCart storefront (React DOM + Tailwind). On web it renders
// directly; on Android/iOS Expo hosts it inside a WebView.
export default function StorefrontDom({ navigate }: StorefrontDomProps) {
  return (
    <>
      <link rel="stylesheet" href={FONTS_URL} />
      <StoreGate onNavigate={navigate} />
    </>
  );
}
