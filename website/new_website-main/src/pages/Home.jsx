import SEO from '../seo/SEO';
import { PAGE_SEO } from '../seo/keywords';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Award, Wrench, Calculator, PhoneCall, Truck, Cog, ArrowRight, ChevronRight, Star, Image as ImageIcon, MessageSquare, BookOpen } from 'lucide-react';
import { useCounter, useIntersectionObserver } from '../hooks/useAnimations';
import TestimonialCarousel from '../components/TestimonialCarousel';
import IndustrialHero from '../components/IndustrialHero';
import FactorySparks from '../components/FactorySparks';
import { asset } from '../utils/asset';

const Home = () => {
  const statsRef = useRef(null);
  const statsVisible = useIntersectionObserver(statsRef, { threshold: 0.3 });

  const stats = [
    { target: 15, label: 'Years Experience', delay: 0 },
    { target: 2000, label: 'Happy Clients', delay: 100 },
    { target: 5000, label: 'Projects Completed', delay: 200 },
    { target: 50, label: 'Expert Team', delay: 300 },
  ];

  const services = [
    {
      icon: Truck,
      title: 'Tipper Fabrication',
      description: 'Heavy-duty tipper bodies for Ashok Leyland, Tata, BharatBenz & Eicher with customized sizes.',
      link: '/services#fabrication',
      cta: 'Explore tipper fabrication services',
    },
    {
      icon: Wrench,
      title: 'Repair & Rebuilding',
      description: 'Complete accident damage repairs with insurance claim support and floor/panel rebuilding.',
      link: '/services#insurance-repair',
      cta: 'Explore truck repair & rebuilding',
    },
    {
      icon: Cog,
      title: 'Hydraulic Systems',
      description: 'Professional hydraulic cylinder fitting, oil tank, hose, and pump service & maintenance.',
      link: '/services#wiring-hydraulic',
      cta: 'Explore hydraulic system services',
    },
  ];

  const projects = [
    {
      image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhCaBMIEk16ogKPNYqDLqZWMz0w7Kv4DMjDsDE_ls1lI0jGBKX1EnLg1kA-U5N56m8VbtNjL8YJ69ic7MhAT4leROPVuLYeOhclPEFACCvc4cbaYWBZ6DvIe8_ZOwt7MJdterXqEdgF-_4GJ1U3QRHlH8kTjJ1LPzw7Efgs8W2myIGRT_BYPBqzGFS7h8I/s1600/WhatsApp%20Image%202025-07-10%20at%203.23.01%20PM.jpeg',
      title: 'Complete Body Project',
      description: 'Full build & finish with premium quality materials',
      badge: 'Completed'
    },
    {
      image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiNhoet0VuAP-knWB75l17mQkJcskqiESdlahWRyC5vhIhPwr4KZt9dZbWsWOo0pliDZ71Wr9LGMJjiHLaq2nQsNdcrgrUmSfulY5WV4Y778ROlz-xLpbOyCWq8FiMmYxPRgNF5FNFWnl-SOlgpO6AVqPEVktRLhZFjRG42QAnBZknBxf3YRqQVdpd8sR8/s1600/WhatsApp%20Image%202025-07-10%20at%203.23.00%20PM%20(4).jpeg',
      title: 'Low Bed Chassis – Eicher',
      description: 'Specialized heavy equipment transporter',
      badge: 'Heavy Duty'
    },
    {
      image: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjZBQ1KTdF4-IPEnDRy3bhmXlFS68ti3u0h5GaYFqscjOAEsEw8TKSw-N649C0kow8F4p9hez2ADA7TtE9LyzNGxzjIrVFpRRgcBBHyiIy4G8uLW_v1CuYkWQepujhY-w_PBqvFfoYdJGtHPLgdBx5vfwkBZCtL62eQmM17ZzL5m8mVfWWUG9mjVketIPw/s2000/Blue%20and%20White%20Modern%20Truck%20Rental%20Flyer%20(2).jpg',
      title: 'NHAI Patrol Unit Box',
      description: 'Custom unit for highway patrol services',
      badge: 'Government'
    }
  ];

  return (
    <>
      <SEO
        title={PAGE_SEO.home.title}
        description={PAGE_SEO.home.description}
        url={PAGE_SEO.home.path}
        keywords={PAGE_SEO.home.keywords}
        type={PAGE_SEO.home.type}
        jsonLdExtra={{
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: 'Where is Malwa Trolley located in Indore?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: '122/1, Bypass Road, Behind Gurudwara & Wine Shop, Nayta Mundla, Nemawar Road, Indore, Madhya Pradesh 452020.',
              },
            },
            {
              '@type': 'Question',
              name: 'What truck body services does Malwa Trolley offer?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Dumper and tipper fabrication, trailer and tip-trailer manufacturing, accident repair under insurance, hydraulics, leaf spring, chassis, cabin repair, welding, painting and custom modifications for Tata, Ashok Leyland, Eicher, BharatBenz and Volvo.',
              },
            },
            {
              '@type': 'Question',
              name: 'How can I get a free estimate?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Fill the free estimate form on malwatrolley.com/estimate or call +91 822 4000 822 / WhatsApp the same number for a quick quote.',
              },
            },
          ],
        }}
      />
    <div className="overflow-x-hidden w-full">
      {/* Hero Section */}
      <IndustrialHero
        intensity="low"
        minHeight="min-h-[42vh] md:min-h-[52vh]"
        imageSrc={asset('images/hero-banner.webp')}
        imageAlt="Malwa Trolley Indore commercial vehicle body workshop"
        priority
      >
          <div className="grid lg:grid-cols-[1fr_2fr] gap-4 md:gap-6 items-center">
            {/* Left Side - Logo (sized to prevent CLS; WebP for LCP) */}
            <div className="flex justify-center lg:justify-start">
              <div className="relative w-[160px] h-[160px] md:w-[220px] md:h-[220px]">
                <div className="absolute -inset-6 rounded-full bg-orange-500/20 blur-2xl animate-ember-pulse" aria-hidden="true" />
                <img
                  src={asset('images/logo-400.webp')}
                  alt="Malwa Trolley Indore logo"
                  width={400}
                  height={400}
                  decoding="sync"
                  fetchPriority="high"
                  className="relative w-full h-full object-contain drop-shadow-2xl"
                />
              </div>
            </div>

            {/* Right Side - Content */}
            <div className="text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-3 md:px-4 py-1 md:py-1.5 rounded-full bg-white/15 backdrop-blur border border-white/25 text-white mb-3 md:mb-4 shadow-[0_0_24px_rgba(249,115,22,0.25)]">
                <Award className="w-3 h-3 md:w-4 md:h-4 text-amber-300" aria-hidden="true" />
                <span className="font-semibold text-xs md:text-sm">Trusted by 2000+ Clients · Factory-built quality</span>
              </div>
              
              <h1 className="text-2xl md:text-4xl lg:text-5xl font-extrabold mb-2 md:mb-3 leading-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]">
                Premium Commercial Vehicle Body Building in{' '}
                <span className="gradient-text bg-gradient-to-r from-accent-red to-accent-orange bg-clip-text text-transparent">
                  Indore
                </span>
              </h1>
              
              <p className="text-sm md:text-base lg:text-lg text-white mb-3 md:mb-4 max-w-2xl">
                Expert fabrication, repair, and customization services for tippers, trailers, and commercial vehicles. 
                Built for durability, safety, and performance on Indian roads.
              </p>
              
              <div className="flex flex-col sm:flex-row flex-wrap gap-2 justify-center lg:justify-start">
                <Link to="/services" className="btn btn-primary bg-gradient-to-r from-accent-red to-accent-orange text-sm md:text-base shadow-[0_8px_30px_rgba(220,38,38,0.35)]">
                  <Wrench className="w-4 h-4 md:w-5 md:h-5" />
                  Explore Services
                </Link>
                <Link to="/estimate" className="btn btn-secondary bg-white text-primary text-sm md:text-base">
                  <Calculator className="w-4 h-4 md:w-5 md:h-5" />
                  Get Free Estimate
                </Link>
                <a href="tel:+918224000822" className="btn btn-ghost text-white border-white/80 hover:bg-white hover:text-primary text-sm md:text-base backdrop-blur-sm">
                  <PhoneCall className="w-4 h-4 md:w-5 md:h-5" />
                  <span className="hidden sm:inline">+91 822 4000 822</span>
                  <span className="sm:hidden">Call Now</span>
                </a>
              </div>
            </div>
          </div>
      </IndustrialHero>

      {/* Stats Section */}
      <section ref={statsRef} className="py-6 md:py-8 lg:py-10 bg-white">
        <div className="container-custom">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
            {stats.map((stat, index) => (
              <StatCard 
                key={index}
                target={stat.target}
                label={stat.label}
                shouldStart={statsVisible}
                delay={stat.delay}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Company Introduction */}
      <section className="py-6 md:py-8 lg:py-10 bg-slate-50">
        <div className="container-custom">
          <div className="w-full">
            {/* Main Heading */}
            <div className="text-center mb-4 md:mb-6">
              <h2 className="text-2xl md:text-3xl lg:text-4xl font-extrabold text-primary mb-3 md:mb-4 leading-tight">
                Malwa Trolley Indore – One-Stop Solution for Dumper, Trailer, Tip-Trailer, Tipper & Heavy Vehicle Body Fabrication
              </h2>
            </div>

            {/* Best Truck Body Builders Box */}
            <div className="bg-white rounded-2xl md:rounded-3xl p-4 md:p-6 shadow-xl mb-4 md:mb-6 border-2 border-accent/20">
              <h3 className="text-xl md:text-2xl lg:text-3xl font-bold text-primary mb-3 md:mb-4 flex items-center justify-center gap-2">
                <span className="text-2xl md:text-3xl">✅</span>
                Best Truck Body Builders & Repairing Services in Indore
              </h3>
              
              <p className="text-base md:text-lg text-slate-700 mb-6">
                If you are searching for heavy commercial vehicle body builders in Indore, look no further than <span className="font-bold text-primary">Malwa Trolley</span>. With <span className="font-bold text-accent">13+ years of industry experience</span> and a strong customer base across Madhya Pradesh, we specialize in:
              </p>

              {/* Services List */}
              <div className="grid sm:grid-cols-2 gap-2 md:gap-3 mb-4">
                <div className="flex items-start gap-3 bg-gradient-to-r from-accent/5 to-transparent p-4 rounded-xl border-l-4 border-accent">
                  <Truck className="w-5 h-5 md:w-6 md:h-6 text-accent flex-shrink-0 mt-1" />
                  <div>
                    <h4 className="font-bold text-primary text-sm md:text-base mb-1">New Making & Fabrication</h4>
                    <p className="text-xs md:text-sm text-slate-600">Dumper, Trailer, Tip-Trailer, Platform Trolley, Semi Low-Bed</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-gradient-to-r from-accent/5 to-transparent p-4 rounded-xl border-l-4 border-accent">
                  <Award className="w-5 h-5 md:w-6 md:h-6 text-accent flex-shrink-0 mt-1" />
                  <div>
                    <h4 className="font-bold text-primary text-sm md:text-base mb-1">Accidental Body Repair</h4>
                    <p className="text-xs md:text-sm text-slate-600">Complete repairs under insurance coverage</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-gradient-to-r from-accent/5 to-transparent p-4 rounded-xl border-l-4 border-accent">
                  <Wrench className="w-5 h-5 md:w-6 md:h-6 text-accent flex-shrink-0 mt-1" />
                  <div>
                    <h4 className="font-bold text-primary text-sm md:text-base mb-1">Cabin Repair & Windshield</h4>
                    <p className="text-xs md:text-sm text-slate-600">Complete cabin restoration and glass replacement</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-gradient-to-r from-accent/5 to-transparent p-4 rounded-xl border-l-4 border-accent">
                  <Cog className="w-5 h-5 md:w-6 md:h-6 text-accent flex-shrink-0 mt-1" />
                  <div>
                    <h4 className="font-bold text-primary text-sm md:text-base mb-1">Wiring & Hydraulic Work</h4>
                    <p className="text-xs md:text-sm text-slate-600">Complete electrical and hydraulic systems, leaf spring work</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-gradient-to-r from-accent/5 to-transparent p-4 rounded-xl border-l-4 border-accent">
                  <Star className="w-5 h-5 md:w-6 md:h-6 text-accent flex-shrink-0 mt-1" />
                  <div>
                    <h4 className="font-bold text-primary text-sm md:text-base mb-1">Chassis & Sub-frame Repair</h4>
                    <p className="text-xs md:text-sm text-slate-600">Painting, denting, and structural work</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-gradient-to-r from-accent/5 to-transparent p-4 rounded-xl border-l-4 border-accent">
                  <PhoneCall className="w-5 h-5 md:w-6 md:h-6 text-accent flex-shrink-0 mt-1" />
                  <div>
                    <h4 className="font-bold text-primary text-sm md:text-base mb-1">Maintenance & Modifications</h4>
                    <p className="text-xs md:text-sm text-slate-600">Welding, part replacement, custom modifications</p>
                  </div>
                </div>
              </div>

              <p className="text-base md:text-lg text-slate-700 bg-slate-50 p-4 md:p-6 rounded-xl border-l-4 border-primary">
                We offer <span className="font-bold text-primary">complete truck and tipper repair services under one roof</span> – from wiring to chassis, body to cabin, suspension to hydraulic systems – all done by skilled technicians using high-grade materials.
              </p>
            </div>

            {/* Why Choose Us */}
            <div className="bg-gradient-to-br from-primary to-primary-dark rounded-2xl md:rounded-3xl p-4 md:p-6 text-white shadow-xl">
              <h3 className="text-xl md:text-2xl lg:text-3xl font-bold mb-4 flex items-center justify-center gap-2">
                <span className="text-2xl md:text-3xl">🧰</span>
                Why Choose Malwa Trolley?
              </h3>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6 mb-6">
                <div className="flex items-start gap-3 bg-white/10 backdrop-blur p-4 rounded-xl">
                  <span className="text-xl md:text-2xl">✔️</span>
                  <div>
                    <p className="font-semibold text-sm md:text-base">Over 3000+ satisfied customers</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-white/10 backdrop-blur p-4 rounded-xl">
                  <span className="text-xl md:text-2xl">✔️</span>
                  <div>
                    <p className="font-semibold text-sm md:text-base">In-house fabrication & repair facility</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-white/10 backdrop-blur p-4 rounded-xl">
                  <span className="text-xl md:text-2xl">✔️</span>
                  <div>
                    <p className="font-semibold text-sm md:text-base">Support for all brands: Ashok Leyland, Tata, BharatBenz, Eicher, Volvo, Caterpillar, and more</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-white/10 backdrop-blur p-4 rounded-xl">
                  <span className="text-xl md:text-2xl">✔️</span>
                  <div>
                    <p className="font-semibold text-sm md:text-base">Insurance claim support for accidental repairs</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-white/10 backdrop-blur p-4 rounded-xl">
                  <span className="text-xl md:text-2xl">✔️</span>
                  <div>
                    <p className="font-semibold text-sm md:text-base">Fast turnaround time & quality guarantee</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 bg-white/10 backdrop-blur p-4 rounded-xl">
                  <span className="text-xl md:text-2xl">✔️</span>
                  <div>
                    <p className="font-semibold text-sm md:text-base">Serving Indore and surrounding districts</p>
                  </div>
                </div>
              </div>

              <div className="text-center bg-white/10 backdrop-blur p-4 md:p-6 rounded-xl border-2 border-white/30">
                <p className="text-base md:text-lg font-semibold">
                  We serve Indore and surrounding districts with timely service and competitive pricing.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Services */}
      <section className="py-6 md:py-8 lg:py-10 bg-slate-50">
        <div className="container-custom">
          <div className="text-center mb-6 md:mb-8">
            <div className="inline-flex items-center gap-2 px-3 md:px-4 py-1.5 md:py-2 rounded-full bg-accent/10 text-accent mb-3 md:mb-4">
              <Star className="w-3 h-3 md:w-4 md:h-4" />
              <span className="font-semibold text-xs md:text-sm">Our Expertise</span>
            </div>
            <h2 className="text-2xl md:text-4xl lg:text-5xl font-extrabold text-primary mb-3 md:mb-4">Premium Services</h2>
            <p className="text-sm md:text-base lg:text-lg text-slate-600 max-w-2xl mx-auto px-4">
              Comprehensive commercial vehicle solutions tailored to your needs
            </p>
          </div>

          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4 md:gap-6">
            {services.map((service, index) => (
              <div key={index} className="service-card stagger-child">
                <div className="w-12 h-12 md:w-16 md:h-16 flex items-center justify-center bg-gradient-to-r from-accent-red to-accent-orange rounded-xl md:rounded-2xl mb-4 md:mb-6 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-5">
                  <service.icon className="w-6 h-6 md:w-8 md:h-8 text-white" />
                </div>
                <h3 className="text-lg md:text-xl font-bold text-primary mb-2">{service.title}</h3>
                <p className="text-sm md:text-base text-slate-600 mb-4">{service.description}</p>
                <Link
                  to={service.link}
                  className="inline-flex items-center gap-2 text-accent font-semibold hover:gap-3 transition-all"
                  title={service.cta}
                >
                  {service.cta} <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>

          <div className="text-center mt-12">
            <Link to="/services" className="btn btn-primary">
              View All Services
              <ChevronRight className="w-5 h-5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Featured Projects */}
      <section className="py-6 md:py-8 lg:py-10 bg-white">
        <div className="container-custom">
          <div className="text-center mb-6 md:mb-8">
            <div className="inline-flex items-center gap-2 px-3 md:px-4 py-1.5 md:py-2 rounded-full bg-amber-100 text-amber-800 mb-3 md:mb-4">
              <ImageIcon className="w-3 h-3 md:w-4 md:h-4" aria-hidden="true" />
              <span className="font-semibold text-xs md:text-sm">Our Work</span>
            </div>
            <h2 className="text-2xl md:text-4xl lg:text-5xl font-extrabold text-primary mb-3 md:mb-4">Featured Projects</h2>
            <p className="text-sm md:text-base lg:text-lg text-slate-600 max-w-2xl mx-auto px-4">
              Check out our recent custom builds and fabrication work
            </p>
          </div>

          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4 md:gap-6">
            {projects.map((project, index) => (
              <div key={index} className="card">
                <div className="w-full aspect-[4/3] mb-4 overflow-hidden rounded-xl bg-slate-100">
                  <img
                    src={project.image}
                    alt={project.title}
                    width={640}
                    height={480}
                    className="w-full h-full object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <div className="badge badge-primary mb-2">{project.badge}</div>
                <h3 className="font-bold text-primary text-lg mb-1">{project.title}</h3>
                <p className="text-sm text-slate-600">{project.description}</p>
              </div>
            ))}
          </div>

          <div className="text-center mt-12">
            <Link to="/gallery" className="btn btn-secondary">
              View Full Gallery
              <ChevronRight className="w-5 h-5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="section-padding bg-primary text-white">
        <div className="container-custom">
          <div className="text-center mb-12">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 backdrop-blur mb-4">
              <MessageSquare className="w-4 h-4 text-amber-300" aria-hidden="true" />
              <span className="font-semibold text-sm">Client Reviews</span>
            </div>
            <h2 className="text-4xl md:text-5xl font-extrabold mb-4">What Our Clients Say</h2>
            <p className="text-lg text-white max-w-2xl mx-auto">
              Trusted by businesses across Madhya Pradesh
            </p>
          </div>

          <TestimonialCarousel />
        </div>
      </section>

      {/* Blog Section */}
      <section className="py-6 md:py-8 lg:py-10 bg-slate-50">
        <div className="container-custom">
          <div className="text-center mb-6 md:mb-8">
            <div className="inline-flex items-center gap-2 px-3 md:px-4 py-1.5 md:py-2 rounded-full bg-accent/10 text-accent mb-3 md:mb-4">
              <BookOpen className="w-3 h-3 md:w-4 md:h-4" />
              <span className="font-semibold text-xs md:text-sm">Latest Updates</span>
            </div>
            <h2 className="text-2xl md:text-4xl lg:text-5xl font-extrabold text-primary mb-3 md:mb-4">Our Blog</h2>
            <p className="text-sm md:text-base lg:text-lg text-slate-600 max-w-2xl mx-auto">
              Expert tips, industry insights & project updates
            </p>
          </div>

          <div className="w-full">
            <a
              href="https://malwatrolley.blogspot.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="block bg-white rounded-2xl md:rounded-3xl p-6 md:p-8 border-2 border-slate-200 hover:border-accent transition-all hover:shadow-xl group"
            >
              <div className="flex items-start gap-4 md:gap-6">
                <div className="w-12 h-12 md:w-16 md:h-16 flex-shrink-0 rounded-xl md:rounded-2xl bg-gradient-to-r from-accent-red to-accent-orange flex items-center justify-center group-hover:scale-110 transition-transform">
                  <BookOpen className="w-6 h-6 md:w-8 md:h-8 text-white" />
                </div>
                <div className="flex-1">
                  <h3 className="text-lg md:text-xl lg:text-2xl font-bold text-primary mb-2 md:mb-3 group-hover:text-accent transition-colors">
                    Malwa Trolley Blog
                  </h3>
                  <p className="text-sm md:text-base text-slate-600 mb-3 md:mb-4">
                    Read our latest articles on truck body fabrication, tipper maintenance tips, industry news, and project showcases. Stay updated with expert insights from our experienced team.
                  </p>
                  <div className="flex items-center gap-2 text-accent font-semibold text-sm md:text-base group-hover:gap-3 transition-all">
                    Visit Blog
                    <ArrowRight className="w-4 h-4 md:w-5 md:h-5" />
                  </div>
                </div>
              </div>
            </a>
          </div>
        </div>
      </section>

      {/* CTA Banner */}
      <section className="cta-factory text-white">
        <FactorySparks intensity="low" />
        <div className="container-custom py-8 relative z-10">
          <div className="flex flex-col md:flex-row gap-6 items-center justify-between">
            <div className="flex-1">
              <h3 className="text-2xl md:text-3xl font-extrabold mb-2">Need Quick Assistance?</h3>
              <p className="text-white/90">Get on-spot inspection, free estimate, or emergency towing service</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a href="tel:+918224000822" className="btn bg-white text-accent hover:bg-slate-100">
                <PhoneCall className="w-5 h-5" />
                Call: +91 822 4000 822
              </a>
              <a
                href="https://wa.me/918224000822"
                target="_blank"
                rel="noopener noreferrer"
                className="btn bg-black/20 text-white hover:bg-black/30 border-2 border-white"
              >
                <MessageSquare className="w-5 h-5" />
                WhatsApp Now
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
    </>
  );
};

const StatCard = ({ target, label, shouldStart, delay }) => {
  const count = useCounter(target, shouldStart, 2000);
  
  return (
    <div className="stat-card" style={{ animationDelay: `${delay}ms` }}>
      <div className="stat-number tabular-nums min-h-[2.5rem] md:min-h-[3rem]">{count}</div>
      <div className="text-slate-700 font-semibold">{label}</div>
    </div>
  );
};

export default Home;
