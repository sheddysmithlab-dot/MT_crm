import { Shield, CheckCircle, FileText, Clock, Wrench, AlertCircle, Building2, ClipboardCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import SEO from '../seo/SEO';
import IndustrialHero from '../components/IndustrialHero';
import FactorySparks from '../components/FactorySparks';
import { PAGE_SEO } from '../seo/keywords';

const Insurance = () => {
  const insuranceCompanies = [
    {
      name: 'New India Assurance',
      type: 'Public Sector',
      features: ['Cashless facility', 'Pan India network', 'Quick claim settlement']
    },
    {
      name: 'National Insurance',
      type: 'Public Sector',
      features: ['Government approved', 'Wide garage network', 'Reliable claims']
    },
    {
      name: 'United India Insurance',
      type: 'Public Sector',
      features: ['Commercial vehicle specialist', 'Fast surveyor response', 'Good claim ratio']
    },
    {
      name: 'Oriental Insurance',
      type: 'Public Sector',
      features: ['Trusted by fleet owners', 'Competitive premiums', 'Strong support']
    },
    {
      name: 'ICICI Lombard',
      type: 'Private Sector',
      features: ['Digital claims', '24/7 support', 'Quick processing']
    },
    {
      name: 'HDFC Ergo',
      type: 'Private Sector',
      features: ['Online claim tracking', 'Cashless repairs', 'Modern processes']
    },
    {
      name: 'Bajaj Allianz',
      type: 'Private Sector',
      features: ['Fast claim settlement', 'Large network', 'Customer friendly']
    },
    {
      name: 'TATA AIG',
      type: 'Private Sector',
      features: ['Comprehensive coverage', 'Efficient claims', 'Good service']
    },
    {
      name: 'Reliance General',
      type: 'Private Sector',
      features: ['Wide coverage', 'Affordable premiums', 'Quick support']
    },
    {
      name: 'SBI General Insurance',
      type: 'Public-Private',
      features: ['Trusted brand', 'Good claim ratio', 'Pan India presence']
    }
  ];

  const requiredDocuments = [
    'Original RC (Registration Certificate)',
    'Valid Insurance Policy Copy',
    'Driving License of the driver',
    'FIR Copy (if third party involved)',
    'Claim Form (duly filled and signed)',
    'Surveyor Report',
    'Original Repair Bills and Invoices',
    'Payment Receipts',
    'Pre and Post Repair Photographs',
    'No Objection Certificate (if financed)'
  ];
  const steps = [
    {
      icon: FileText,
      title: 'Report Accident',
      description: 'Contact your insurance company and file a claim immediately after the accident'
    },
    {
      icon: Shield,
      title: 'Surveyor Inspection',
      description: 'Insurance surveyor will inspect the vehicle and assess the damage'
    },
    {
      icon: Wrench,
      title: 'Repair Work',
      description: 'We coordinate with surveyor and start repair work with genuine parts'
    },
    {
      icon: CheckCircle,
      title: 'Final Settlement',
      description: 'Complete documentation and claim settlement with insurance company'
    }
  ];

  const services = [
    'Direct coordination with insurance surveyors',
    'Complete accident damage assessment',
    'Genuine parts replacement',
    'Body repair and fabrication',
    'Painting and finishing work',
    'Documentation support for claims',
    'Quick turnaround time',
    'Cashless claim facility (selected insurers)'
  ];

  return (
    <>
      <SEO
        title={PAGE_SEO.insurance.title}
        description={PAGE_SEO.insurance.description}
        url={PAGE_SEO.insurance.path}
        keywords={PAGE_SEO.insurance.keywords}
        type={PAGE_SEO.insurance.type}
        jsonLdExtra={{
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: 'Which insurance companies does Malwa Trolley work with?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'New India Assurance, National Insurance, United India, Oriental, ICICI Lombard, HDFC Ergo, Bajaj Allianz, TATA AIG, Reliance General, SBI General and other major insurers for commercial vehicle accident claims.',
              },
            },
            {
              '@type': 'Question',
              name: 'Do you offer cashless accident repair?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Yes. We support cashless claim facility with surveyor coordination and full documentation assistance for eligible policies.',
              },
            },
          ],
        }}
      />
    <div className="min-h-screen bg-white">
      {/* Page Header */}
      <IndustrialHero intensity="medium" compact minHeight="min-h-[28vh] md:min-h-[32vh]">
          <div className="flex items-center gap-3 md:gap-4 mb-3 md:mb-4">
            <Shield className="w-8 h-8 md:w-10 md:h-10 lg:w-12 lg:h-12 drop-shadow-lg" />
            <h1 className="text-2xl md:text-4xl lg:text-5xl font-extrabold">Insurance Repair Services</h1>
          </div>
          <p className="text-base md:text-lg lg:text-xl text-white/90 max-w-3xl">
            Expert accident repair services with complete insurance claim support for all major insurance companies in India
          </p>
      </IndustrialHero>

      {/* Supported Insurance Companies */}
      <section className="py-6 md:py-8 lg:py-10 bg-slate-50">
        <div className="container-custom">
          <div className="text-center mb-6 md:mb-8">
            <Building2 className="w-10 h-10 md:w-12 md:h-12 text-accent mx-auto mb-3 md:mb-4" />
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-primary mb-3 md:mb-4">
              We Work With All Major Insurance Companies
            </h2>
            <p className="text-sm md:text-base lg:text-lg text-slate-600 max-w-3xl mx-auto">
              Authorized repair facility for all leading insurance providers in India - Public & Private Sector
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
            {insuranceCompanies.map((company, index) => (
              <div
                key={index}
                className="bg-white rounded-xl md:rounded-2xl p-4 md:p-6 border-2 border-slate-200 hover:border-accent transition-all hover:shadow-lg"
              >
                <div className="flex items-start justify-between mb-2 md:mb-3">
                  <h3 className="text-base md:text-lg lg:text-xl font-bold text-primary">{company.name}</h3>
                  <span className="px-2 md:px-3 py-0.5 md:py-1 bg-blue-100 text-blue-700 text-[10px] md:text-xs font-semibold rounded-full">
                    {company.type}
                  </span>
                </div>
                <ul className="space-y-1.5 md:space-y-2">
                  {company.features.map((feature, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs md:text-sm text-slate-600">
                      <CheckCircle className="w-3 h-3 md:w-4 md:h-4 text-green-600 flex-shrink-0 mt-0.5" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-8 text-center">
            <p className="text-slate-600 text-sm">
              And many other insurance companies across India
            </p>
          </div>
        </div>
      </section>

      {/* Process Steps */}
      <section className="py-6 md:py-8 lg:py-10">
        <div className="container-custom">
          <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-primary text-center mb-6 md:mb-8">
            Insurance Claim Process
          </h2>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            {steps.map((step, index) => (
              <div key={index} className="text-center stagger-child">
                <div className="relative mb-4 md:mb-6">
                  <div className="w-16 h-16 md:w-20 md:h-20 mx-auto rounded-full bg-gradient-to-r from-accent-red to-accent-orange flex items-center justify-center">
                    <step.icon className="w-8 h-8 md:w-10 md:h-10 text-white" />
                  </div>
                  <div className="absolute -top-1 md:-top-2 -right-1 md:-right-2 w-6 h-6 md:w-8 md:h-8 bg-primary rounded-full flex items-center justify-center text-white font-bold text-xs md:text-sm">
                    {index + 1}
                  </div>
                </div>
                <h3 className="text-base md:text-lg lg:text-xl font-bold text-primary mb-1 md:mb-2">{step.title}</h3>
                <p className="text-xs md:text-sm lg:text-base text-slate-600">{step.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Services Offered */}
      <section className="py-6 md:py-8 lg:py-10">
        <div className="container-custom">
          <div className="w-full">
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-primary text-center mb-6 md:mb-8">
              Our Insurance Repair Services
            </h2>

            <div className="grid sm:grid-cols-2 gap-3 md:gap-4">
              {services.map((service, index) => (
                <div
                  key={index}
                  className="flex items-start gap-2 md:gap-3 bg-slate-50 p-3 md:p-4 rounded-lg md:rounded-xl border border-slate-200 hover:border-accent transition"
                >
                  <CheckCircle className="w-4 h-4 md:w-5 md:h-5 lg:w-6 lg:h-6 text-accent flex-shrink-0 mt-0.5" />
                  <span className="text-xs md:text-sm lg:text-base text-slate-700">{service}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Required Documents */}
      <section className="py-6 md:py-8 lg:py-10 bg-slate-50">
        <div className="container-custom">
          <div className="w-full">
            <div className="text-center mb-6 md:mb-8">
              <ClipboardCheck className="w-10 h-10 md:w-12 md:h-12 text-accent mx-auto mb-3 md:mb-4" />
              <h2 className="text-2xl md:text-3xl lg:text-4xl font-bold text-primary mb-3 md:mb-4">
                Required Documents for Insurance Claim
              </h2>
              <p className="text-sm md:text-base lg:text-lg text-slate-600">
                Keep these documents ready for smooth claim processing
              </p>
            </div>

            <div className="bg-white rounded-xl md:rounded-2xl p-6 md:p-8 border-2 border-slate-200 shadow-lg">
              <div className="grid sm:grid-cols-2 gap-x-6 md:gap-x-8 gap-y-3 md:gap-y-4">
                {requiredDocuments.map((doc, index) => (
                  <div key={index} className="flex items-start gap-2 md:gap-3">
                    <div className="w-5 h-5 md:w-6 md:h-6 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <span className="text-accent font-bold text-xs md:text-sm">{index + 1}</span>
                    </div>
                    <span className="text-xs md:text-sm lg:text-base text-slate-700">{doc}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Important Information */}
      <section className="py-6 md:py-8 lg:py-10">
        <div className="container-custom px-4">
          <div className="bg-amber-50 border-2 border-amber-200 rounded-xl md:rounded-2xl p-6 md:p-8 mb-6 md:mb-8">
            <div className="flex items-start gap-3 md:gap-4">
              <AlertCircle className="w-6 h-6 md:w-8 md:h-8 text-amber-600 flex-shrink-0" />
              <div>
                <h3 className="text-lg md:text-xl lg:text-2xl font-bold text-amber-900 mb-3 md:mb-4">⚠️ Important Guidelines & Precautions</h3>
                <ul className="space-y-3 text-amber-900">
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 font-bold">1.</span>
                    <span><strong>Immediate Reporting:</strong> Inform your insurance company within 24 hours of the accident. Delay may lead to claim rejection.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 font-bold">2.</span>
                    <span><strong>FIR Mandatory:</strong> Get FIR copy from police if third party is involved or if vehicle is stolen/damaged severely.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 font-bold">3.</span>
                    <span><strong>Document Everything:</strong> Take clear photographs of damaged vehicle from all angles before moving it.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 font-bold">4.</span>
                    <span><strong>Wait for Surveyor:</strong> Do NOT start repairs before insurance surveyor inspects the vehicle. This is critical.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 font-bold">5.</span>
                    <span><strong>Original Documents:</strong> Keep all original documents ready - RC, Insurance Policy, DL, PAN Card for verification.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 font-bold">6.</span>
                    <span><strong>Authorized Garage:</strong> Get vehicle repaired only at authorized/approved garages for cashless facility.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 font-bold">7.</span>
                    <span><strong>Genuine Parts Only:</strong> Insist on genuine/OEM parts. Duplicate parts may void warranty and future claims.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 font-bold">8.</span>
                    <span><strong>Depreciation:</strong> Be aware of depreciation on parts - Rubber/Plastic (50%), Fiber (30%), Metal parts (nil in first year).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 font-bold">9.</span>
                    <span><strong>Save All Bills:</strong> Keep all repair bills, payment receipts, and invoices safely for final claim settlement.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-amber-600 font-bold">10.</span>
                    <span><strong>Time Limit:</strong> Submit claim within policy time limit (usually 30-45 days). Late submission may be rejected.</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="bg-blue-50 border-2 border-blue-200 rounded-2xl p-8">
            <div className="flex items-start gap-4">
              <Clock className="w-8 h-8 text-blue-600 flex-shrink-0" />
              <div>
                <h3 className="text-2xl font-bold text-blue-900 mb-4">📝 Claim Settlement Process Timeline</h3>
                <div className="space-y-3 text-blue-900">
                  <p><strong>Day 0:</strong> Accident occurs → Inform insurance company immediately</p>
                  <p><strong>Day 1-2:</strong> Surveyor visits → Damage assessment and estimation</p>
                  <p><strong>Day 3:</strong> Approval from insurance company → Repair work can start</p>
                  <p><strong>Day 4-10:</strong> Repair work in progress → Quality checks at each stage</p>
                  <p><strong>Day 11-12:</strong> Final surveyor inspection → Verification of completed work</p>
                  <p><strong>Day 13-15:</strong> Claim settlement → Payment processing</p>
                  <p className="text-sm italic mt-4">*Timeline may vary based on extent of damage and insurance company procedures</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="cta-factory text-white py-16 relative">
        <FactorySparks intensity="low" />
        <div className="container-custom text-center relative z-10">
          <h3 className="text-3xl md:text-4xl font-extrabold mb-4">
            Need Help with Insurance Claim?
          </h3>
          <p className="text-lg text-white/90 mb-8 max-w-2xl mx-auto">
            Our experienced team will guide you through the entire process
          </p>
          <div className="flex flex-wrap gap-4 justify-center">
            <a href="tel:+918224000821" className="btn bg-white text-accent hover:bg-slate-100">
              Call: +91 822 4000 821
            </a>
            <Link to="/estimate" className="btn bg-black/20 text-white hover:bg-black/30 border-2 border-white">
              Get Free Estimate
            </Link>
          </div>
        </div>
      </section>
    </div>
    </>
  );
};

export default Insurance;
