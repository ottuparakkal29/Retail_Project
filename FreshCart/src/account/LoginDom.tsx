'use dom';

import type { DOMProps } from 'expo/dom';

import '../storefront/index.css';
import '../inventory/inventory.css';
import { LoginPage } from './LoginPage';

// A link, because the development server drops web-font imports from CSS files.
const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..600;1,9..40,400&family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@600;700&display=swap';

interface LoginDomProps {
  dom?: DOMProps;
}

/** Sign in and sign up, for customers and shops. */
export default function LoginDom(_props: LoginDomProps) {
  return (
    <>
      <link rel="stylesheet" href={FONTS_URL} />
      <LoginPage />
    </>
  );
}
