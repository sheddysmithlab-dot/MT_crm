import { useState } from 'react';
import { Calculator, Send } from 'lucide-react';
import SEO from '../seo/SEO';
import IndustrialHero from '../components/IndustrialHero';
import { PAGE_SEO } from '../seo/keywords';

const LEAD_API_URL = '/lead-api.php';

const Estimate = () => {
  const [formData, setFormData] = useState({
    name: '',
    vehicle: '',
    phone: '',
    reg: '',
    damage: [],
    towing: 'No',
    datetime: '',
    city: '',
    notes: '',
    website: '', // honeypot
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const damageOptions = [
    'Accidental repair',
    'New',
    'Old full repair',
    'Modification',
    'Convertion',
    'Body building',
    'Other'
  ];

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    
    if (type === 'checkbox') {
      setFormData(prev => ({
        ...prev,
        damage: checked
          ? [...prev.damage, value]
          : prev.damage.filter(item => item !== value)
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: value
      }));
    }
  };

  const saveLeadToCrm = async () => {
    const res = await fetch(LEAD_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        city: formData.city.trim(),
        vehicle: formData.vehicle.trim(),
        reg: formData.reg.trim(),
        damage: formData.damage,
        towing: formData.towing,
        datetime: formData.datetime,
        notes: formData.notes.trim(),
        website: formData.website,
        source: 'website',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.detail || 'Could not save lead to CRM');
    }
    return data;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitting(true);

    try {
      await saveLeadToCrm();
    } catch (err) {
      setSubmitError(err.message || 'CRM save failed');
      setSubmitting(false);
      return;
    }

    const damages = formData.damage.length > 0 
      ? formData.damage.map(d => `  - ${d}`).join('\n')
      : '  Not specified';
    
    const message = `
━━━━━━━━━━━━━━━━━━━━━━━
🚛 ESTIMATE REQUEST
━━━━━━━━━━━━━━━━━━━━━━━

📋 CONTACT
━━━━━━━━━━━━━━━━━━━━━━━
Name:
  ${formData.name || 'Not specified'}

Phone Number:
  ${formData.phone || 'Not specified'}

📋 VEHICLE DETAILS
━━━━━━━━━━━━━━━━━━━━━━━
Vehicle Type:
  ${formData.vehicle || 'Not specified'}

Registration Number:
  ${formData.reg || 'Not specified'}

━━━━━━━━━━━━━━━━━━━━━━━
🔧 SERVICE REQUIRED
━━━━━━━━━━━━━━━━━━━━━━━
Damage/Work Needed:
${damages}

Towing Required:
  ${formData.towing}

━━━━━━━━━━━━━━━━━━━━━━━
📅 PREFERRED DATE & TIME
━━━━━━━━━━━━━━━━━━━━━━━
  ${formData.datetime || 'Not specified'}

━━━━━━━━━━━━━━━━━━━━━━━
📍 LOCATION
━━━━━━━━━━━━━━━━━━━━━━━
  ${formData.city || 'Not specified'}

━━━━━━━━━━━━━━━━━━━━━━━
💬 ADDITIONAL NOTES
━━━━━━━━━━━━━━━━━━━━━━━
  ${formData.notes || 'None'}

━━━━━━━━━━━━━━━━━━━━━━━
📞 Malwa Trolley, Indore
    `.trim();

    const whatsappURL = `https://wa.me/918224000822?text=${encodeURIComponent(message)}`;
    window.open(whatsappURL, '_blank');
    setSubmitting(false);
  };

  return (
    <>
      <SEO
        title={PAGE_SEO.estimate.title}
        description={PAGE_SEO.estimate.description}
        url={PAGE_SEO.estimate.path}
        keywords={PAGE_SEO.estimate.keywords}
        type={PAGE_SEO.estimate.type}
      />
    <div className="min-h-screen bg-white">
      {/* Page Header */}
      <IndustrialHero intensity="medium" compact minHeight="min-h-[28vh] md:min-h-[32vh]">
          <div className="flex items-center gap-3 md:gap-4 mb-3 md:mb-4">
            <Calculator className="w-8 h-8 md:w-10 md:h-10 lg:w-12 lg:h-12 drop-shadow-lg" />
            <h1 className="text-2xl md:text-4xl lg:text-5xl font-extrabold">Get Free Estimate</h1>
          </div>
          <p className="text-base md:text-lg lg:text-xl text-white/90 max-w-3xl">
            Fill out the form below — we save your lead in CRM and open WhatsApp for a quick quote
          </p>
      </IndustrialHero>

      {/* Estimate Form */}
      <section className="py-6 md:py-8 lg:py-10">
        <div className="container-custom max-w-none w-full">
          <div className="bg-slate-50 rounded-2xl md:rounded-3xl p-4 md:p-6 lg:p-8 xl:p-10 border border-slate-200 w-full max-w-5xl mx-auto">
            <form onSubmit={handleSubmit} className="space-y-4 md:space-y-6">
              {/* Honeypot */}
              <input
                type="text"
                name="website"
                value={formData.website}
                onChange={handleChange}
                tabIndex={-1}
                autoComplete="off"
                className="hidden"
                aria-hidden="true"
              />

              {/* Name */}
              <div>
                <label className="block font-semibold text-sm md:text-base text-slate-700 mb-2">Your Name *</label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  required
                  className="form-input text-sm md:text-base"
                  placeholder="Full name"
                />
              </div>

              {/* Phone Number */}
              <div>
                <label className="block font-semibold text-sm md:text-base text-slate-700 mb-2">Phone Number *</label>
                <input
                  type="tel"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  required
                  pattern="[0-9+\-\s]{10,15}"
                  inputMode="tel"
                  className="form-input text-sm md:text-base"
                  placeholder="10-digit mobile number"
                />
              </div>

              {/* Vehicle Type */}
              <div>
                <label className="block font-semibold text-sm md:text-base text-slate-700 mb-2">Vehicle Type *</label>
                <input
                  type="text"
                  name="vehicle"
                  value={formData.vehicle}
                  onChange={handleChange}
                  required
                  className="form-input text-sm md:text-base"
                  placeholder="e.g., Tata 407, Ashok Leyland, Eicher, BharatBenz"
                />
              </div>

              {/* Registration Number */}
              <div>
                <label className="block font-semibold text-sm md:text-base text-slate-700 mb-2">Registration Number</label>
                <input
                  type="text"
                  name="reg"
                  value={formData.reg}
                  onChange={handleChange}
                  className="form-input text-sm md:text-base"
                  placeholder="MP 09 XX 1234"
                />
              </div>

              {/* Damage/Work Required */}
              <div>
                <label className="block font-semibold text-sm md:text-base text-slate-700 mb-2 md:mb-3">Damage / Work Required *</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 md:gap-3">
                  {damageOptions.map((option) => (
                    <label key={option} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        name="damage"
                        value={option}
                        checked={formData.damage.includes(option)}
                        onChange={handleChange}
                        className="w-4 h-4 text-accent rounded focus:ring-accent"
                      />
                      <span className="text-sm text-slate-700">{option}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Towing Required */}
              <div>
                <label className="block font-semibold text-slate-700 mb-2">Towing Required?</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="towing"
                      value="Yes"
                      checked={formData.towing === 'Yes'}
                      onChange={handleChange}
                      className="w-4 h-4 text-accent focus:ring-accent"
                    />
                    <span className="text-slate-700">Yes</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="towing"
                      value="No"
                      checked={formData.towing === 'No'}
                      onChange={handleChange}
                      className="w-4 h-4 text-accent focus:ring-accent"
                    />
                    <span className="text-slate-700">No</span>
                  </label>
                </div>
              </div>

              {/* Preferred Date/Time */}
              <div>
                <label className="block font-semibold text-slate-700 mb-2">Preferred Date & Time</label>
                <input
                  type="datetime-local"
                  name="datetime"
                  value={formData.datetime}
                  onChange={handleChange}
                  className="form-input"
                />
              </div>

              {/* City/Location */}
              <div>
                <label className="block font-semibold text-slate-700 mb-2">City / Location *</label>
                <input
                  type="text"
                  name="city"
                  value={formData.city}
                  onChange={handleChange}
                  required
                  className="form-input"
                  placeholder="Enter your city or location"
                />
              </div>

              {/* Additional Notes */}
              <div>
                <label className="block font-semibold text-slate-700 mb-2">Additional Notes</label>
                <textarea
                  name="notes"
                  value={formData.notes}
                  onChange={handleChange}
                  className="form-textarea"
                  rows="4"
                  placeholder="Any specific requirements or details..."
                />
              </div>

              {submitError ? (
                <p className="text-sm text-red-600 text-center">{submitError}</p>
              ) : null}

              {/* Submit Button */}
              <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
                <Send className="w-5 h-5" />
                {submitting ? 'Saving lead…' : 'Get Estimate via WhatsApp'}
              </button>

              <p className="text-sm text-slate-600 text-center">
                Your request is saved as a CRM lead, then WhatsApp opens with the same details
              </p>
            </form>
          </div>
        </div>
      </section>
    </div>
    </>
  );
};

export default Estimate;
