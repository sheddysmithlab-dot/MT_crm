import { Truck, Wrench, Cog, Zap, PaintBucket, Cable, Shield, Users, Clock, CheckCircle, Award } from 'lucide-react';
import SEO from '../seo/SEO';
import IndustrialHero from '../components/IndustrialHero';
import { PAGE_SEO } from '../seo/keywords';

const Services = () => {
  const services = [
    {
      icon: Truck,
      title: 'New Making & Fabrication',
      id: 'fabrication',
      items: [
        'Dumper Body Fabrication - Heavy-duty construction for all major brands',
        'Trailer Manufacturing - Custom designs for cargo transport',
        'Tip-Trailer Fabrication - Multiaxle trailers for bulk materials',
        'Platform Trolley - Flat-bed solutions for versatile loading',
        'Semi Low-Bed Trailers - Specialized for heavy equipment transport'
      ]
    },
    {
      icon: Shield,
      title: 'Accidental Body Repair under Insurance',
      id: 'insurance-repair',
      items: [
        'Direct coordination with insurance surveyors',
        'Complete accident damage assessment and repair',
        'Insurance claim support and documentation',
        'Genuine parts replacement',
        'Quick turnaround time for claims',
        'Restoration to original specifications'
      ]
    },
    {
      icon: Wrench,
      title: 'Complete Cabin Repair & Windshield Replacement',
      id: 'cabin',
      items: [
        'Cabin interior fixing and upholstery',
        'Windshield glass replacement and fitting',
        'Door and window repairs',
        'Dashboard restoration',
        'Complete cabin restoration',
        'Panel beating and dent removal'
      ]
    },
    {
      icon: Zap,
      title: 'Wiring, Hydraulic & Leaf Spring Work',
      id: 'wiring-hydraulic',
      items: [
        'Complete truck rewiring services',
        'Hydraulic cylinder fitting and replacement',
        'Leaf spring repair and replacement',
        'Hydraulic pump service and repair',
        'Oil tank installation and maintenance',
        'Electrical system diagnostics'
      ]
    },
    {
      icon: Cog,
      title: 'Chassis Repair, Sub-frame Work, Painting & Denting',
      id: 'chassis',
      items: [
        'Heavy-duty welding and fabrication',
        'Bent or damaged chassis straightening',
        'Sub-frame repair and reinforcement',
        'Industrial-grade paint application',
        'Denting and panel beating',
        'Rust treatment and prevention'
      ]
    },
    {
      icon: Cable,
      title: 'Maintenance, Welding, Part Replacement & Custom Modifications',
      id: 'maintenance',
      items: [
        'Regular maintenance and servicing',
        'Structural welding and repair',
        'Genuine part replacement',
        'Custom body modifications',
        'Performance upgrades',
        'Preventive maintenance programs'
      ]
    }
  ];

  const whyChooseUs = [
    {
      icon: Users,
      title: 'Over 3000+ Satisfied Customers',
      description: 'Trusted by thousands across Madhya Pradesh'
    },
    {
      icon: Wrench,
      title: 'In-house Fabrication & Repair Facility',
      description: 'Complete workshop with advanced equipment'
    },
    {
      icon: Truck,
      title: 'Support for All Brands',
      description: 'Ashok Leyland, Tata, BharatBenz, Eicher, Volvo, Caterpillar & more'
    },
    {
      icon: Shield,
      title: 'Insurance Claim Support',
      description: 'Expert assistance for accidental repairs'
    },
    {
      icon: Clock,
      title: 'Fast Turnaround Time',
      description: 'Quick and efficient service delivery'
    },
    {
      icon: Award,
      title: 'Quality Guarantee',
      description: 'High-grade materials and skilled technicians'
    }
  ];

  return (
    <>
      <SEO
        title={PAGE_SEO.services.title}
        description={PAGE_SEO.services.description}
        url={PAGE_SEO.services.path}
        keywords={PAGE_SEO.services.keywords}
        type={PAGE_SEO.services.type}
      />
    <div className="min-h-screen bg-white">
      {/* Page Header */}
      <IndustrialHero intensity="medium" compact minHeight="min-h-[26vh] md:min-h-[30vh]">
          <h1 className="text-2xl md:text-4xl lg:text-5xl font-extrabold mb-2 md:mb-3">Our Services</h1>
          <p className="text-base md:text-lg lg:text-xl text-white/90 max-w-3xl">
            Comprehensive commercial vehicle body building, repair, and fabrication services in Indore
          </p>
      </IndustrialHero>

      {/* Introduction Section */}
      <section className="py-6 md:py-8 bg-slate-50">
        <div className="container-custom">
          <div className="w-full text-center mb-4 md:mb-6">
            <h2 className="text-xl md:text-3xl lg:text-4xl font-extrabold text-primary mb-3 md:mb-4">
              Malwa Trolley Indore – One-Stop Solution for Dumper, Trailer, Tip-Trailer, Tipper & Heavy Vehicle Body Fabrication
            </h2>
            <div className="bg-white rounded-2xl md:rounded-3xl p-4 md:p-6 shadow-lg">
              <h3 className="text-lg md:text-2xl font-bold text-primary mb-2 md:mb-3">
                ✅ Best Truck Body Builders & Repairing Services in Indore
              </h3>
              <p className="text-sm md:text-base lg:text-lg text-slate-700 mb-3 md:mb-4">
                If you are searching for heavy commercial vehicle body builders in Indore, look no further than <span className="font-bold text-primary">Malwa Trolley</span>. With <span className="font-bold">13+ years of industry experience</span> and a strong customer base across Madhya Pradesh, we specialize in complete truck and tipper repair services under one roof.
              </p>
              <p className="text-sm md:text-base text-slate-700">
                From wiring to chassis, body to cabin, suspension to hydraulic systems – all done by skilled technicians using high-grade materials.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Services Grid */}
      <section className="py-6 md:py-8">
        <div className="container-custom">
          <div className="text-center mb-4 md:mb-6">
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-extrabold text-primary mb-2 md:mb-3">
              Our Specialized Services
            </h2>
            <p className="text-sm md:text-base lg:text-lg text-slate-600 max-w-2xl mx-auto">
              Complete solutions for all your commercial vehicle needs
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4 md:gap-6">
            {services.map((service, index) => (
              <div
                key={index}
                id={service.id}
                className="service-card"
              >
                <div className="w-12 h-12 md:w-14 md:h-14 flex items-center justify-center bg-gradient-to-r from-accent-red to-accent-orange rounded-xl md:rounded-2xl mb-2 md:mb-3">
                  <service.icon className="w-6 h-6 md:w-7 md:h-7 text-white" />
                </div>
                <h2 className="text-lg md:text-xl font-bold text-primary mb-2">{service.title}</h2>
                <ul className="space-y-1.5">
                  {service.items.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 md:gap-3">
                      <CheckCircle className="w-4 h-4 md:w-5 md:h-5 text-green-600 mt-0.5 flex-shrink-0" />
                      <span className="text-xs md:text-sm lg:text-base text-slate-700">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Why Choose Us Section */}
      <section className="py-6 md:py-8 bg-slate-50">
        <div className="container-custom">
          <div className="text-center mb-4 md:mb-6">
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-extrabold text-primary mb-2 md:mb-3">
              🧰 Why Choose Malwa Trolley?
            </h2>
            <p className="text-sm md:text-base lg:text-lg text-slate-600 max-w-2xl mx-auto">
              Over a decade of excellence in commercial vehicle services
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
            {whyChooseUs.map((feature, index) => (
              <div
                key={index}
                className="bg-white rounded-xl md:rounded-2xl p-4 md:p-5 shadow-lg hover:shadow-xl transition-shadow"
              >
                <div className="w-12 h-12 md:w-14 md:h-14 flex items-center justify-center bg-gradient-to-r from-accent-red to-accent-orange rounded-xl mb-2 md:mb-3">
                  <feature.icon className="w-6 h-6 md:w-7 md:h-7 text-white" />
                </div>
                <h3 className="text-base md:text-lg lg:text-xl font-bold text-primary mb-1.5">{feature.title}</h3>
                <p className="text-sm md:text-base text-slate-600">{feature.description}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 text-center bg-white rounded-2xl p-6 shadow-lg max-w-3xl mx-auto">
            <p className="text-lg text-slate-700">
              We serve <span className="font-bold text-primary">Indore and surrounding districts</span> with timely service and competitive pricing.
            </p>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="bg-gradient-to-r from-accent-red to-accent-orange text-white py-6 md:py-8">
        <div className="container-custom text-center">
          <h3 className="text-xl md:text-2xl lg:text-3xl font-extrabold mb-3 md:mb-4">Ready to Get Started?</h3>
          <p className="text-sm md:text-base lg:text-lg text-white/90 mb-4 md:mb-6 max-w-2xl mx-auto">
            Contact us today for expert commercial vehicle services
          </p>
          <div className="flex flex-col sm:flex-row flex-wrap gap-3 md:gap-4 justify-center">
            <a href="tel:+918224000822" className="btn bg-white text-accent hover:bg-slate-100 text-sm md:text-base">
              Call: +91 822 4000 822
            </a>
            <a
              href="https://wa.me/918224000822"
              target="_blank"
              rel="noopener noreferrer"
              className="btn bg-black/20 text-white hover:bg-black/30 border-2 border-white text-sm md:text-base">
              WhatsApp Now
              WhatsApp Now
            </a>
          </div>
        </div>
      </section>
    </div>
    </>
  );
};

export default Services;
