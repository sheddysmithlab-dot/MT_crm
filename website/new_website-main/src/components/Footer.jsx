import { Link } from 'react-router-dom';
import { Facebook, Youtube, MessageCircle, Phone, Mail, MapPin } from 'lucide-react';
import { asset } from '../utils/asset';

const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      className="bg-primary text-slate-300"
      itemScope
      itemType="https://schema.org/AutoRepair"
    >
      <meta itemProp="name" content="Malwa Trolley" />
      <meta itemProp="url" content="https://www.malwatrolley.com" />
      <div className="w-full py-6 md:py-8 px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12">
        <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 mb-4 md:mb-6">
          {/* Brand */}
          <div>
            <div className="flex items-center gap-2 md:gap-3 mb-3 md:mb-4">
              <img
                src={asset('images/logo-80.webp')}
                className="h-8 md:h-10 w-8 md:w-10 object-contain"
                alt="Malwa Trolley Indore truck body builders logo"
                width="80"
                height="80"
                itemProp="image"
                decoding="async"
                loading="lazy"
              />
              <span className="text-white font-extrabold text-base md:text-lg" itemProp="name">Malwa Trolley</span>
            </div>
            <p className="text-xs md:text-sm text-slate-300 mb-3 md:mb-4" itemProp="description">
              Premium commercial vehicle body building, repair & fabrication in Indore — dumper, tipper, trailer & insurance accident repair.
            </p>
            <div className="flex gap-2 md:gap-3">
              <a
                href="https://www.facebook.com/malwatrolleyindore"
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 md:w-10 md:h-10 rounded-full bg-white/15 hover:bg-accent flex items-center justify-center transition"
                aria-label="Malwa Trolley on Facebook"
              >
                <Facebook className="w-4 h-4 md:w-5 md:h-5" aria-hidden="true" />
              </a>
              <a
                href="https://www.youtube.com/channel/UCgRXaWMjmrXytdzsefMSjcw"
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 md:w-10 md:h-10 rounded-full bg-white/15 hover:bg-accent flex items-center justify-center transition"
                aria-label="Malwa Trolley on YouTube"
              >
                <Youtube className="w-4 h-4 md:w-5 md:h-5" aria-hidden="true" />
              </a>
              <a
                href="https://wa.me/918224000822"
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 md:w-10 md:h-10 rounded-full bg-white/15 hover:bg-accent flex items-center justify-center transition"
                aria-label="WhatsApp Malwa Trolley"
              >
                <MessageCircle className="w-4 h-4 md:w-5 md:h-5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h4 className="text-white font-bold mb-3 md:mb-4 text-sm md:text-base">Quick Links</h4>
            <ul className="space-y-1.5 md:space-y-2 text-xs md:text-sm">
              <li><Link to="/services" className="hover:text-white transition">Services</Link></li>
              <li><Link to="/gallery" className="hover:text-white transition">Gallery</Link></li>
              <li><Link to="/estimate" className="hover:text-white transition">Get Estimate</Link></li>
              <li><Link to="/contact" className="hover:text-white transition">Contact</Link></li>
            </ul>
          </div>

          {/* Services */}
          <div>
            <h4 className="text-white font-bold mb-3 md:mb-4 text-sm md:text-base">Services</h4>
            <ul className="space-y-1.5 md:space-y-2 text-xs md:text-sm">
              <li><Link to="/services#fabrication" className="hover:text-white transition">Tipper Fabrication</Link></li>
              <li><Link to="/services#insurance-repair" className="hover:text-white transition">Repair & Rebuilding</Link></li>
              <li><Link to="/services#wiring-hydraulic" className="hover:text-white transition">Hydraulic Systems</Link></li>
              <li><Link to="/insurance" className="hover:text-white transition">Insurance Repair</Link></li>
            </ul>
          </div>

          {/* Contact Info — Local NAP for Google */}
          <div itemProp="address" itemScope itemType="https://schema.org/PostalAddress">
            <h4 className="text-white font-bold mb-3 md:mb-4 text-sm md:text-base">Contact Info</h4>
            <ul className="space-y-2 md:space-y-3 text-xs md:text-sm">
              <li className="flex items-start gap-2">
                <Phone className="w-3 h-3 md:w-4 md:h-4 mt-1 flex-shrink-0" />
                <div>
                  <a href="tel:+918224000822" className="hover:text-white transition block" itemProp="telephone">+91 822 4000 822</a>
                  <a href="tel:+918224000821" className="hover:text-white transition block">+91 822 4000 821</a>
                  <a href="tel:+918224000820" className="hover:text-white transition block">+91 822 4000 820</a>
                </div>
              </li>
              <li className="flex items-start gap-2">
                <Mail className="w-3 h-3 md:w-4 md:h-4 mt-1 flex-shrink-0" />
                <a href="mailto:malwatrolley@gmail.com" className="hover:text-white transition" itemProp="email">
                  malwatrolley@gmail.com
                </a>
              </li>
              <li className="flex items-start gap-2">
                <MapPin className="w-3 h-3 md:w-4 md:h-4 mt-1 flex-shrink-0" />
                <span>
                  <span itemProp="streetAddress">122/1, Bypass Road, Behind Gurudwara & Wine Shop, Nayta Mundla, Nemawar Road</span>,{' '}
                  <span itemProp="addressLocality">Indore</span> - <span itemProp="postalCode">452020</span>
                  <meta itemProp="addressRegion" content="Madhya Pradesh" />
                  <meta itemProp="addressCountry" content="IN" />
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-slate-700 pt-3 md:pt-4 flex flex-col md:flex-row items-center justify-between gap-2 md:gap-3">
          <div className="text-xs md:text-sm text-center md:text-left">© {currentYear} Malwa Trolley, Indore. All rights reserved.</div>
          <nav className="flex flex-wrap justify-center gap-3 md:gap-4 text-xs md:text-sm" aria-label="SEO links">
            <Link to="/services" className="hover:text-white transition" title="Truck body fabrication services Indore">Services</Link>
            <Link to="/insurance" className="hover:text-white transition" title="Insurance accident repair Indore">Insurance</Link>
            <Link to="/estimate" className="hover:text-white transition" title="Free truck repair estimate">Estimate</Link>
            <Link to="/contact" className="hover:text-white transition" title="Contact Malwa Trolley">Contact</Link>
            <a href="/sitemap.xml" className="hover:text-white transition">Sitemap</a>
            <a href="/robots.txt" className="hover:text-white transition">Robots</a>
          </nav>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
