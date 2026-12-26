'use dom';

import type { DOMProps } from 'expo/dom';

import App from './App';
import './index.css';

// Renders the FreshCart storefront (React DOM + Tailwind). On web it renders
// directly; on Android/iOS Expo hosts it inside a WebView.
export default function StorefrontDom(_props: { dom?: DOMProps }) {
  return <App />;
}
