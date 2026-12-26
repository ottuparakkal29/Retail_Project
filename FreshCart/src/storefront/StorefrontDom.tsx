'use dom';

import type { DOMProps } from 'expo/dom';

import App from './App';
import './index.css';

interface StorefrontDomProps {
  dom?: DOMProps;
  /** Native-side router navigation, e.g. navigate('/delivery'). */
  navigate?: (path: string) => void;
}

// Renders the FreshCart storefront (React DOM + Tailwind). On web it renders
// directly; on Android/iOS Expo hosts it inside a WebView.
export default function StorefrontDom({ navigate }: StorefrontDomProps) {
  return <App onNavigate={navigate} />;
}
