import { useState } from 'react';
import { Phone, Mail, MapPin, Facebook, Youtube, MessageCircle, Send } from 'lucide-react';
import SEO from '../seo/SEO';
import IndustrialHero from '../components/IndustrialHero';
import { PAGE_SEO } from '../seo/keywords';

const Contact = () => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    service: '',
    message: ''
  });

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    
    const message = `
📞 Contact Inquiry - Malwa Trolley

👤 Name: ${formData.name}
📧 Email: ${formData.email}
📱 Phone: ${formData.phone}
🏢 Service: ${formData.service}

💬 Message:
${formData.message}
    `.trim();

    const whatsappURL = `https://wa.me/918224000822?text=${encodeURIComponent(message)}`;
    window.open(whatsappURL, '_blank');
  };

  return (
    <>
      <SEO
        title={PAGE_SEO.contact.title}
        description={PAGE_SEO.contact.description}
        url={PAGE_SEO.contact.path}
        keywords={PAGE_SEO.contact.keywords}
        type={PAGE_SEO.contact.type}
      />
    <div className="min-h-screen bg-white">
      {/* Page Header */}
      <IndustrialHero intensity="medium" compact minHeight="min-h-[28vh] md:min-h-[34vh]">
          <h1 className="text-2xl md:text-4xl lg:text-5xl font-extrabold mb-2 md:mb-3">Contact Us</h1>
          <p className="text-base md:text-lg lg:text-xl text-white/90 max-w-3xl">
            Get in touch with us for all your commercial vehicle needs
          </p>
      </IndustrialHero>

      {/* Contact Info & Form */}
      <section className="py-6 md:py-10 lg:py-12">
        <div className="container-custom">
          <div className="grid lg:grid-cols-2 gap-6 md:gap-10">
            {/* Contact Information */}
            <div className="space-y-4 md:space-y-6">
              <div>
                <h2 className="text-2xl md:text-3xl font-bold text-primary mb-3 md:mb-4">Get in Touch</h2>
                <p className="text-sm md:text-base text-slate-600 mb-4 md:mb-6">
                  We're here to assist you with truck body building, tipper repair, trailer fabrication, 
                  hydraulics, and accidental repairs.
                </p>
              </div>

              {/* Contact Cards */}
              <div className="space-y-2 md:space-y-3">
                <div className="bg-slate-50 rounded-xl md:rounded-2xl p-3 md:p-5 border border-slate-200">
                  <div className="flex items-start gap-3 md:gap-4">
                    <div className="w-10 h-10 md:w-12 md:h-12 rounded-lg md:rounded-xl bg-gradient-to-r from-accent-red to-accent-orange flex items-center justify-center flex-shrink-0">
                      <Phone className="w-5 h-5 md:w-6 md:h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm md:text-base text-primary mb-1 md:mb-2">Phone</h3>
                      <a href="tel:+918224000822" className="text-sm md:text-base text-slate-700 hover:text-accent transition block">
                        +91 822 4000 822 (Director)
                      </a>
                      <a href="tel:+918224000821" className="text-sm md:text-base text-slate-700 hover:text-accent transition block">
                        +91 822 4000 821 (Projects)
                      </a>
                      <a href="tel:+918224000820" className="text-sm md:text-base text-slate-700 hover:text-accent transition block">
                        +91 822 4000 820 (Marketing)
                      </a>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-xl md:rounded-2xl p-4 md:p-6 border border-slate-200">
                  <div className="flex items-start gap-3 md:gap-4">
                    <div className="w-10 h-10 md:w-12 md:h-12 rounded-lg md:rounded-xl bg-gradient-to-r from-accent-red to-accent-orange flex items-center justify-center flex-shrink-0">
                      <Mail className="w-5 h-5 md:w-6 md:h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm md:text-base text-primary mb-1 md:mb-2">Email</h3>
                      <a href="mailto:malwatrolley@gmail.com" className="text-sm md:text-base text-slate-700 hover:text-accent transition">
                        malwatrolley@gmail.com
                      </a>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-xl md:rounded-2xl p-4 md:p-6 border border-slate-200">
                  <div className="flex items-start gap-3 md:gap-4">
                    <div className="w-10 h-10 md:w-12 md:h-12 rounded-lg md:rounded-xl bg-gradient-to-r from-accent-red to-accent-orange flex items-center justify-center flex-shrink-0">
                      <MapPin className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="font-bold text-primary mb-2">Workshop Address</h3>
                      <p className="text-slate-700 mb-3">
                        122/1, Bypass Road, Behind Gurudwara & Wine Shop,<br />
                        Nayta Mundla, Nemawar Road,<br />
                        Indore, Madhya Pradesh – 452020
                      </p>
                      <a
                        href="https://www.google.com/maps/place/malwa+trolley/@22.6808123,75.917314,17z"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent font-semibold hover:underline"
                      >
                        View on Google Maps →
                      </a>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-xl md:rounded-2xl p-4 md:p-6 border border-slate-200">
                  <h3 className="font-bold text-sm md:text-base text-primary mb-2 md:mb-3">Working Hours</h3>
                  <p className="text-xs md:text-sm lg:text-base text-slate-700">Monday – Saturday: 10:00 AM – 8:00 PM</p>
                  <p className="text-xs md:text-sm lg:text-base text-slate-700">Sunday: Closed</p>
                </div>
              </div>

              {/* Social Links */}
              <div>
                <h3 className="font-bold text-sm md:text-base text-primary mb-3 md:mb-4">Follow Us</h3>
                <div className="flex gap-2 md:gap-3">
                  <a
                    href="https://www.facebook.com/malwatrolleyindore"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-slate-100 hover:bg-accent flex items-center justify-center transition"
                  >
                    <Facebook className="w-4 h-4 md:w-5 md:h-5" />
                  </a>
                  <a
                    href="https://www.youtube.com/@malwatrolley4612"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-slate-100 hover:bg-accent flex items-center justify-center transition"
                  >
                    <Youtube className="w-4 h-4 md:w-5 md:h-5" />
                  </a>
                  <a
                    href="https://wa.me/918224000822"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-slate-100 hover:bg-accent flex items-center justify-center transition"
                  >
                    <MessageCircle className="w-4 h-4 md:w-5 md:h-5" />
                  </a>
                </div>
              </div>
            </div>

            {/* Contact Form */}
            <div className="bg-slate-50 rounded-2xl md:rounded-3xl p-6 md:p-8 border border-slate-200">
              <h2 className="text-xl md:text-2xl font-bold text-primary mb-4 md:mb-6">Send us a Message</h2>
              <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6">
                <div>
                  <label className="block font-semibold text-sm md:text-base text-slate-700 mb-2">Your Name *</label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    required
                    className="form-input"
                    placeholder="Enter your name"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-2">Email Address *</label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    required
                    className="form-input"
                    placeholder="your@email.com"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-2">Phone Number *</label>
                  <input
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    required
                    className="form-input"
                    placeholder="+91 xxxxx xxxxx"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-2">Service Required</label>
                  <select
                    name="service"
                    value={formData.service}
                    onChange={handleChange}
                    className="form-select"
                  >
                    <option value="">Select a service</option>
                    <option value="Tipper Fabrication">Tipper Fabrication</option>
                    <option value="Repair & Rebuilding">Repair & Rebuilding</option>
                    <option value="Trailer Manufacturing">Trailer Manufacturing</option>
                    <option value="Hydraulic Systems">Hydraulic Systems</option>
                    <option value="Insurance Repair">Insurance Repair</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-2">Message *</label>
                  <textarea
                    name="message"
                    value={formData.message}
                    onChange={handleChange}
                    required
                    className="form-textarea"
                    rows="4"
                    placeholder="Tell us about your requirements..."
                  />
                </div>

                <button type="submit" className="btn btn-primary w-full">
                  <Send className="w-5 h-5" />
                  Send Message via WhatsApp
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* Map Section — edge to edge */}
      <section className="py-8 md:py-12 bg-slate-50">
        <div className="w-full px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 mb-6">
          <h2 className="text-3xl font-bold text-primary text-center">Find Us</h2>
        </div>
        <div className="w-full overflow-hidden shadow-xl">
            <iframe
              src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3680.3647!2d75.917314!3d22.6808123!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3962e3405c2fc295%3A0xb2e63834782de1e4!2sMalwa%20Trolley!5e0!3m2!1sen!2sin!4v1234567890"
              width="100%"
              height="450"
              style={{ border: 0 }}
              allowFullScreen=""
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              title="Malwa Trolley Location"
            />
        </div>
      </section>
    </div>
    </>
  );
};

export default Contact;
