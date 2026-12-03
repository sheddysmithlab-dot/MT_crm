import FactorySparks from './FactorySparks';

/**
 * Shared industrial hero shell — steel heat + welding sparks.
 */
export default function IndustrialHero({
  children,
  className = '',
  minHeight = 'min-h-[35vh] md:min-h-[45vh]',
  imageSrc,
  imageAlt = 'Malwa Trolley workshop',
  intensity = 'high',
  compact = false,
  priority = false,
}) {
  return (
    <section
      className={`relative w-full flex items-center overflow-hidden bg-steel-night ${minHeight} ${className}`}
    >
      {/* Workshop photo — no zoom animation (prevents CLS) */}
      {imageSrc ? (
        <div className="absolute inset-0 z-0 overflow-hidden">
          <img
            src={imageSrc}
            alt={imageAlt}
            width={800}
            height={450}
            decoding={priority ? 'sync' : 'async'}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            className="w-full h-full object-cover opacity-[0.28]"
          />
        </div>
      ) : null}

      <div className="absolute inset-0 z-0 hero-heat-layer" />
      <div className="absolute inset-0 z-0 hero-steel-grid opacity-[0.14]" aria-hidden="true" />
      <div className="absolute inset-0 z-0 hero-vignette" aria-hidden="true" />
      <div
        className="absolute -left-20 top-1/4 w-72 h-72 rounded-full bg-accent-orange/20 blur-3xl animate-ember-pulse"
        aria-hidden="true"
      />
      <div
        className="absolute -right-16 bottom-0 w-80 h-80 rounded-full bg-accent-red/15 blur-3xl animate-ember-pulse-delayed"
        aria-hidden="true"
      />

      <FactorySparks intensity={intensity} />

      <div className="absolute inset-0 z-[2] pointer-events-none hero-light-sweep" aria-hidden="true" />

      <div
        className={`w-full relative z-10 text-white px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 ${
          compact ? 'py-6 md:py-8' : 'py-5 md:py-8 lg:py-10'
        }`}
      >
        {children}
      </div>

      <div
        className="absolute inset-x-0 bottom-0 h-24 z-[2] pointer-events-none bg-gradient-to-t from-orange-500/20 via-transparent to-transparent"
        aria-hidden="true"
      />
    </section>
  );
}
