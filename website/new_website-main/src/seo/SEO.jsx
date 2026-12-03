import { Helmet } from 'react-helmet-async';
import { SITE, CORE_KEYWORDS, mergeKeywords } from './keywords';
import { websiteSchema, organizationExtras, offerCatalogSchema } from './schema';

const BREADCRUMB_LABELS = {
  '/': 'Home',
  '/services': 'Services',
  '/gallery': 'Gallery',
  '/estimate': 'Free Estimate',
  '/insurance': 'Insurance Repair',
  '/contact': 'Contact',
};

function buildBreadcrumbs(urlPath) {
  const path = urlPath === '/' ? '/' : urlPath.replace(/\/$/, '') || '/';
  const items = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Home',
      item: `${SITE.origin}/`,
    },
  ];
  if (path !== '/') {
    items.push({
      '@type': 'ListItem',
      position: 2,
      name: BREADCRUMB_LABELS[path] || path.replace(/^\//, ''),
      item: `${SITE.origin}${path}`,
    });
  }
  return {
    '@type': 'BreadcrumbList',
    '@id': `${SITE.origin}${path}#breadcrumb`,
    itemListElement: items,
  };
}

function orgSchema(imageUrl) {
  return {
    '@type': ['AutoBodyShop', 'AutoRepair', 'LocalBusiness'],
    '@id': `${SITE.origin}/#business`,
    name: SITE.name,
    alternateName: [SITE.legalName, 'Malwa Truck Body Builders Indore'],
    image: [imageUrl, SITE.logo],
    logo: {
      '@type': 'ImageObject',
      url: SITE.logo,
      width: 512,
      height: 512,
    },
    url: SITE.origin,
    telephone: [SITE.phonePrimary, SITE.phoneProjects, SITE.phoneMarketing],
    email: SITE.email,
    priceRange: '₹₹',
    currenciesAccepted: 'INR',
    paymentAccepted: 'Cash, UPI, Bank Transfer, Insurance Claim',
    address: {
      '@type': 'PostalAddress',
      streetAddress: SITE.address.street,
      addressLocality: SITE.address.locality,
      addressRegion: SITE.address.region,
      postalCode: SITE.address.postal,
      addressCountry: SITE.address.country,
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: SITE.geo.lat,
      longitude: SITE.geo.lng,
    },
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        opens: '10:00',
        closes: '20:00',
      },
    ],
    areaServed: [
      { '@type': 'City', name: 'Indore' },
      { '@type': 'City', name: 'Dewas' },
      { '@type': 'City', name: 'Ujjain' },
      { '@type': 'State', name: 'Madhya Pradesh' },
      { '@type': 'Country', name: 'India' },
    ],
    description:
      'Leading truck body builders in Indore — dumper fabrication, tipper repair, trailer manufacturing, insurance claim support, hydraulics & chassis work. 15+ years, 3000+ customers.',
    sameAs: SITE.sameAs,
    contactPoint: [
      {
        '@type': 'ContactPoint',
        telephone: SITE.phonePrimary,
        contactType: 'customer service',
        areaServed: 'IN-MP',
        availableLanguage: ['English', 'Hindi'],
      },
      {
        '@type': 'ContactPoint',
        telephone: SITE.phoneProjects,
        contactType: 'technical support',
        areaServed: 'IN-MP',
        availableLanguage: ['English', 'Hindi'],
      },
      {
        '@type': 'ContactPoint',
        telephone: SITE.phoneMarketing,
        contactType: 'sales',
        areaServed: 'IN-MP',
        availableLanguage: ['English', 'Hindi'],
      },
    ],
    ...organizationExtras(),
  };
}

function webPageSchema({ title, description, fullUrl, imageUrl, type, path }) {
  return {
    '@type': type === 'WebSite' ? 'WebPage' : type || 'WebPage',
    '@id': `${fullUrl}#webpage`,
    name: title,
    headline: title,
    description,
    url: fullUrl,
    isPartOf: { '@id': `${SITE.origin}/#website` },
    about: { '@id': `${SITE.origin}/#business` },
    primaryImageOfPage: { '@type': 'ImageObject', url: imageUrl },
    inLanguage: ['en-IN', 'hi-IN'],
    dateModified: new Date().toISOString().slice(0, 10),
    breadcrumb: { '@id': `${SITE.origin}${path === '/' ? '' : path}#breadcrumb` },
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['h1', 'meta[name="description"]'],
    },
  };
}

/**
 * High-impact Google SEO head + JSON-LD @graph.
 * HelmetProvider wraps the app once in App.jsx.
 */
export default function SEO({
  title,
  description,
  url = '/',
  image,
  keywords = '',
  type = 'WebPage',
  noIndex = false,
  jsonLdExtra = null,
}) {
  const path = url === '/' ? '/' : url.startsWith('/') ? url : `/${url}`;
  const fullTitle = title?.includes('Malwa Trolley')
    ? title
    : title
      ? `${title} | Malwa Trolley Indore`
      : 'Malwa Trolley — Best Truck Body Builders in Indore';
  const fullUrl = `${SITE.origin}${path === '/' ? '/' : path}`;
  const imageUrl = image?.startsWith('http')
    ? image
    : `${SITE.origin}/${String(image || 'data_master/logo.png').replace(/^\//, '')}`;
  const metaKeywords = mergeKeywords(keywords, CORE_KEYWORDS);
  const desc = (description || '').slice(0, 320);
  const modified = new Date().toISOString();

  const graphs = [
    websiteSchema(),
    orgSchema(imageUrl),
    offerCatalogSchema(),
    webPageSchema({ title: fullTitle, description: desc, fullUrl, imageUrl, type, path }),
    buildBreadcrumbs(path),
  ];
  if (jsonLdExtra) {
    if (Array.isArray(jsonLdExtra)) graphs.push(...jsonLdExtra);
    else graphs.push(jsonLdExtra);
  }

  const stripCtx = (node) => {
    if (!node || typeof node !== 'object') return node;
    const { '@context': _c, ...rest } = node;
    return rest;
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': graphs.map(stripCtx),
  };

  return (
    <Helmet prioritizeSeoTags>
      <html lang="en-IN" />
      <title>{fullTitle}</title>
      <meta name="description" content={desc} />
      <meta name="keywords" content={metaKeywords} />
      <link rel="canonical" href={fullUrl} />
      <link rel="alternate" hrefLang="en-IN" href={fullUrl} />
      <link rel="alternate" hrefLang="hi-IN" href={fullUrl} />
      <link rel="alternate" hrefLang="x-default" href={fullUrl} />
      <link rel="manifest" href="/manifest.webmanifest" />

      <meta
        name="robots"
        content={
          noIndex
            ? 'noindex, nofollow'
            : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
        }
      />
      <meta name="googlebot" content={noIndex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'} />
      <meta name="bingbot" content={noIndex ? 'noindex, nofollow' : 'index, follow'} />
      <meta name="author" content={SITE.name} />
      <meta name="publisher" content={SITE.name} />
      <meta name="copyright" content={`© ${new Date().getFullYear()} ${SITE.name}`} />
      <meta name="language" content="English, Hindi" />
      <meta name="revisit-after" content="1 days" />
      <meta name="distribution" content="global" />
      <meta name="rating" content="general" />
      <meta name="referrer" content="strict-origin-when-cross-origin" />
      <meta name="format-detection" content="telephone=yes" />
      <meta name="HandheldFriendly" content="true" />
      <meta name="MobileOptimized" content="width" />

      <meta name="geo.region" content="IN-MP" />
      <meta name="geo.placename" content="Indore, Madhya Pradesh" />
      <meta name="geo.position" content={`${SITE.geo.lat};${SITE.geo.lng}`} />
      <meta name="ICBM" content={`${SITE.geo.lat}, ${SITE.geo.lng}`} />

      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={SITE.name} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={desc} />
      <meta property="og:image" content={imageUrl} />
      <meta property="og:image:secure_url" content={imageUrl} />
      <meta property="og:image:type" content="image/png" />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={`${SITE.name} — truck body builders Indore`} />
      <meta property="og:url" content={fullUrl} />
      <meta property="og:locale" content="en_IN" />
      <meta property="og:locale:alternate" content="hi_IN" />
      <meta property="og:updated_time" content={modified} />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={desc} />
      <meta name="twitter:image" content={imageUrl} />
      <meta name="twitter:label1" content="Location" />
      <meta name="twitter:data1" content="Indore, MP" />
      <meta name="twitter:label2" content="Call" />
      <meta name="twitter:data2" content="+91 822 4000 822" />

      <meta property="business:contact_data:street_address" content={SITE.address.street} />
      <meta property="business:contact_data:locality" content={SITE.address.locality} />
      <meta property="business:contact_data:region" content={SITE.address.region} />
      <meta property="business:contact_data:postal_code" content={SITE.address.postal} />
      <meta property="business:contact_data:country_name" content="India" />
      <meta property="business:contact_data:phone_number" content={SITE.phonePrimary} />
      <meta property="business:contact_data:website" content={SITE.origin} />

      <meta name="theme-color" content="#0f172a" />
      <meta name="msapplication-TileColor" content="#0f172a" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content={SITE.name} />
      <meta name="application-name" content={SITE.name} />

      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
    </Helmet>
  );
}
