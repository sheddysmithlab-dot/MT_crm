import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Ensures SPA route changes reset scroll — helps UX + crawl consistency. */
export default function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }, [pathname]);
  return null;
}
