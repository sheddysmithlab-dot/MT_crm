import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X, Phone, MessageCircle } from 'lucide-react';
import { asset } from '../utils/asset';

const Header = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const navigation = [
    { name: 'Home', path: '/' },
    { name: 'Services', path: '/services' },
    { name: 'Gallery', path: '/gallery' },
    { name: 'Estimate', path: '/estimate' },
    { name: 'Insurance', path: '/insurance' },
    { name: 'Contact', path: '/contact' },
  ];

  const isActive = (path) => location.pathname === path;

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:bg-white focus:text-primary focus:px-4 focus:py-2 focus:rounded-lg focus:shadow-lg"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-50 backdrop-blur-md bg-white/90 border-b border-slate-200/80 shadow-[0_4px_24px_rgba(15,23,42,0.06)]">
        <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 py-1.5 md:py-2 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2 hover:opacity-80 transition" title="Malwa Trolley — Home">
            <img
              src={asset('images/logo-80.webp')}
              className="h-8 md:h-10 w-8 md:w-10 object-contain"
              alt="Malwa Trolley Indore logo"
              width="80"
              height="80"
              decoding="async"
            />
            <span className="text-primary font-extrabold text-sm md:text-lg tracking-wide">Malwa Trolley</span>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-4 xl:gap-6 text-primary font-semibold text-sm" aria-label="Main">
            {navigation.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={`nav-link ${isActive(item.path) ? 'active' : ''}`}
                aria-current={isActive(item.path) ? 'page' : undefined}
              >
                {item.name}
              </Link>
            ))}
          </nav>

          {/* Desktop CTAs */}
          <div className="hidden md:flex items-center gap-2">
            <a href="tel:+918224000821" className="btn btn-primary text-xs md:text-sm px-4 py-2" aria-label="Call Malwa Trolley +91 822 4000 821">
              <Phone className="w-3 h-3 md:w-4 md:h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Call Us</span>
            </a>
            <a
              href="https://wa.me/918224000822?text=Hi%20Malwa%20Trolley"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary text-xs md:text-sm px-4 py-2"
              aria-label="WhatsApp Malwa Trolley for truck body quote"
            >
              <MessageCircle className="w-3 h-3 md:w-4 md:h-4" aria-hidden="true" />
              <span className="hidden sm:inline">WhatsApp</span>
            </a>
          </div>

          {/* Mobile Menu Button */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 text-primary hover:bg-slate-100 rounded-lg transition"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </header>

      {/* Mobile Menu */}
      <div
        className={`fixed inset-0 z-40 lg:hidden transition-all duration-300 ${
          mobileMenuOpen ? 'visible' : 'invisible'
        }`}
      >
        <div
          className={`absolute inset-0 bg-black/60 transition-opacity duration-300 ${
            mobileMenuOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={() => setMobileMenuOpen(false)}
        />
        <div
          className={`absolute right-0 top-0 bottom-0 w-full max-w-xs bg-primary text-white transform transition-transform duration-300 overflow-y-auto ${
            mobileMenuOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="flex flex-col gap-3 p-6 pt-16 pb-safe">
            {navigation.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setMobileMenuOpen(false)}
                className={`text-base font-semibold hover:text-accent transition px-4 py-3 rounded-lg ${
                  isActive(item.path) ? 'bg-white/10 text-accent' : ''
                }`}
              >
                {item.name}
              </Link>
            ))}
            <div className="pt-4 border-t border-white/20 space-y-2">
              <a
                href="tel:+918224000822"
                className="flex items-center justify-center gap-2 px-4 py-3 bg-accent text-white rounded-lg font-semibold"
              >
                <Phone className="w-4 h-4" />
                Call Now
              </a>
              <a
                href="https://wa.me/918224000822"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-4 py-3 bg-white/10 text-white rounded-lg font-semibold"
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default Header;
