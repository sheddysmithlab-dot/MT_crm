import {
  Brain,
  Boxes,
  Building2,
  Globe,
  Mail,
  MapPin,
  Phone,
  Shield,
  Sparkles,
} from 'lucide-react';

const AboutTab = () => {
  return (
    <div className="min-h-[calc(100vh-8rem)] flex flex-col -m-6">
      <div className="flex-1 bg-gradient-to-b from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
          {/* Hero */}
          <header className="text-center space-y-3">
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-teal-600 dark:text-teal-400">
              About
            </p>
            <h1 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white">
              Malwa CRM
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Complete business CRM for jobs, customers, accounts, inventory, and
              daily operations — built for speed, clarity, and control.
            </p>
          </header>

          {/* General Intelligence */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 shadow-sm overflow-hidden">
            <div className="px-5 sm:px-7 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400">
                <Brain className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  General Intelligence Service &amp; Module
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Built-in smart layer for Malwa CRM
                </p>
              </div>
            </div>

            <div className="px-5 sm:px-7 py-6 space-y-5">
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                Malwa CRM ka General Intelligence Service CRM data ko samajhkar
                quick answers, summaries, aur guided actions deta hai. Yeh module
                customers, ledger, jobs, aur WhatsApp inbox jaise areas se connected
                rehta hai — taaki aap search, review, aur updates bina complex
                navigation ke kar saken.
              </p>

              <div className="grid sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-100 dark:border-slate-700">
                  <Sparkles className="h-5 w-5 text-amber-500 mb-2" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                    Smart Assist
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Inbox digests, record lookup, aur natural language se CRM help.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-100 dark:border-slate-700">
                  <Boxes className="h-5 w-5 text-sky-500 mb-2" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                    Module Link
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Jobs, customers, ledger, aur resources ke saath secure connect.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-100 dark:border-slate-700">
                  <Shield className="h-5 w-5 text-emerald-500 mb-2" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                    Controlled Access
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Admin gates se read/write aur service pause/resume manage hota hai.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Product snapshot */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 px-5 sm:px-7 py-6">
            <div className="flex items-center gap-3 mb-4">
              <Building2 className="h-5 w-5 text-slate-500" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                What Malwa CRM Covers
              </h2>
            </div>
            <ul className="grid sm:grid-cols-2 gap-2 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex gap-2"><span className="text-teal-500">•</span> Job &amp; challan workflow</li>
              <li className="flex gap-2"><span className="text-teal-500">•</span> Customer &amp; vendor masters</li>
              <li className="flex gap-2"><span className="text-teal-500">•</span> Accounts, ledger &amp; vouchers</li>
              <li className="flex gap-2"><span className="text-teal-500">•</span> Inventory &amp; rate memory</li>
              <li className="flex gap-2"><span className="text-teal-500">•</span> WhatsApp data capture</li>
              <li className="flex gap-2"><span className="text-teal-500">•</span> Branch, users &amp; security controls</li>
            </ul>
          </section>
        </div>
      </div>

      {/* Developer company footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-6">
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-400 mb-1">
                Developed by
              </p>
              <h3 className="text-xl font-black text-white">Sheddy Smith Lab</h3>
              <p className="text-sm text-teal-300 mt-1">Innovation &amp; Excellence</p>
              <p className="text-xs text-slate-400 mt-3 max-w-sm">
                Software design &amp; development partner for Malwa CRM — product
                engineering, modules, and ongoing support.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 text-sm min-w-[220px]">
              <div className="flex items-center gap-2.5">
                <MapPin className="h-4 w-4 text-teal-400 shrink-0" />
                <span>Indore, Madhya Pradesh</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 text-teal-400 shrink-0" />
                <a href="tel:7447000198" className="hover:text-white transition-colors">
                  7447000198
                </a>
              </div>
              <div className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 text-teal-400 shrink-0" />
                <a
                  href="mailto:Malwa-crm@gmail.com"
                  className="hover:text-white transition-colors break-all"
                >
                  Malwa-crm@gmail.com
                </a>
              </div>
              <div className="flex items-center gap-2.5">
                <Globe className="h-4 w-4 text-teal-400 shrink-0" />
                <a
                  href="http://www.SheddySmithLab.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white underline underline-offset-2 transition-colors"
                >
                  www.SheddySmithLab.com
                </a>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
            <span>© {new Date().getFullYear()} Sheddy Smith Lab. All rights reserved.</span>
            <span>Malwa CRM — General Intelligence ready</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default AboutTab;
