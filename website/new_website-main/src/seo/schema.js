import { SITE } from './keywords';

export const GOOGLE_MAPS_URL =
  'https://www.google.com/maps?q=Malwa+Trolley+Indore+Nemawar+Road&ll=22.680812,75.917314';

export const SERVICE_OFFERS = [
  {
    name: 'Dumper & Tipper Body Fabrication',
    description: 'Heavy-duty dumper and tipper body fabrication for Tata, Ashok Leyland, Eicher, BharatBenz and Volvo in Indore.',
    url: `${SITE.origin}/services#fabrication`,
  },
  {
    name: 'Trailer & Tip-Trailer Manufacturing',
    description: 'Custom trailer, tip-trailer, platform trolley and semi low-bed fabrication for commercial transport.',
    url: `${SITE.origin}/services#fabrication`,
  },
  {
    name: 'Accident Repair Under Insurance',
    description: 'Cashless and claim-supported accidental body repair with surveyor coordination for major insurers.',
    url: `${SITE.origin}/insurance`,
  },
  {
    name: 'Hydraulic & Leaf Spring Services',
    description: 'Hydraulic cylinder, pump, hose, oil tank and leaf spring repair for tippers and dumpers.',
    url: `${SITE.origin}/services#wiring-hydraulic`,
  },
  {
    name: 'Chassis Cabin Welding Painting',
    description: 'Chassis repair, cabin restoration, windshield replacement, welding, denting and painting.',
    url: `${SITE.origin}/services`,
  },
  {
    name: 'Free Fabrication Estimate',
    description: 'Instant free estimate for truck body fabrication and repair via WhatsApp and CRM lead form.',
    url: `${SITE.origin}/estimate`,
  },
];

export function websiteSchema() {
  return {
    '@type': 'WebSite',
    '@id': `${SITE.origin}/#website`,
    url: SITE.origin,
    name: SITE.name,
    alternateName: SITE.legalName,
    inLanguage: ['en-IN', 'hi-IN'],
    publisher: { '@id': `${SITE.origin}/#business` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SITE.origin}/gallery?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function organizationExtras() {
  return {
    hasMap: GOOGLE_MAPS_URL,
    knowsAbout: [
      'Truck body building',
      'Dumper fabrication',
      'Tipper repair',
      'Trailer manufacturing',
      'Insurance claim accident repair',
      'Hydraulic systems',
      'Chassis repair',
      'NHAI patrol unit box fabrication',
    ],
    slogan: 'Premium commercial vehicle body building in Indore',
    foundingDate: '2010',
    numberOfEmployees: {
      '@type': 'QuantitativeValue',
      value: 50,
    },
    makesOffer: SERVICE_OFFERS.map((s) => ({
      '@type': 'Offer',
      itemOffered: {
        '@type': 'Service',
        name: s.name,
        description: s.description,
        url: s.url,
        areaServed: {
          '@type': 'AdministrativeArea',
          name: 'Madhya Pradesh',
        },
        provider: { '@id': `${SITE.origin}/#business` },
      },
    })),
  };
}

export function offerCatalogSchema() {
  return {
    '@type': 'OfferCatalog',
    '@id': `${SITE.origin}/#services`,
    name: 'Malwa Trolley Commercial Vehicle Services',
    itemListElement: SERVICE_OFFERS.map((s, i) => ({
      '@type': 'OfferCatalog',
      name: s.name,
      itemListElement: [
        {
          '@type': 'Offer',
          position: i + 1,
          itemOffered: {
            '@type': 'Service',
            name: s.name,
            description: s.description,
            url: s.url,
          },
        },
      ],
    })),
  };
}
