import { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const testimonials = [
  {
    text: "Excellent work quality! Got my tipper body fabricated here and the finish is outstanding. The team is very professional and delivers on time. Highly recommended for commercial vehicle work.",
    author: "Rajesh Sharma",
    role: "Transport Business Owner",
    initials: "RS"
  },
  {
    text: "Best service in Indore for dumper repair. They handled my insurance claim smoothly and rebuilt my damaged tipper like new. Very satisfied with their workmanship.",
    author: "Amit Kumar",
    role: "Fleet Manager",
    initials: "AK"
  },
  {
    text: "Professional hydraulic system installation. The team knows their work well. Quick service and fair pricing. Will definitely come back for future projects.",
    author: "Vijay Jain",
    role: "Logistics Company",
    initials: "VJ"
  }
];

const TestimonialCarousel = () => {
  const [currentSlide, setCurrentSlide] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % testimonials.length);
    }, 5000);

    return () => clearInterval(timer);
  }, []);

  const nextSlide = () => {
    setCurrentSlide((prev) => (prev + 1) % testimonials.length);
  };

  const prevSlide = () => {
    setCurrentSlide((prev) => (prev - 1 + testimonials.length) % testimonials.length);
  };

  return (
    <div className="w-full relative">
      <div className="relative min-h-[200px] md:min-h-[240px]">
        {testimonials.map((testimonial, index) => (
          <div
            key={index}
            className={`absolute inset-0 transition-all duration-500 ${
              index === currentSlide ? 'opacity-100 visible' : 'opacity-0 invisible'
            }`}
          >
            <div className="bg-white text-slate-700 rounded-2xl md:rounded-3xl p-5 md:p-6 lg:p-8 shadow-xl relative">
              <div className="absolute -top-4 md:-top-6 left-6 md:left-8 text-6xl md:text-7xl lg:text-9xl font-bold text-accent/10 leading-none">"</div>
              <p className="text-sm md:text-base lg:text-lg mb-4 md:mb-5 lg:mb-6 relative z-10">{testimonial.text}</p>
              <div className="flex items-center gap-3 md:gap-4">
                <div className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-gradient-to-r from-gold to-yellow-500 flex items-center justify-center font-bold text-white text-sm md:text-base">
                  {testimonial.initials}
                </div>
                <div>
                  <div className="font-bold text-primary text-sm md:text-base">{testimonial.author}</div>
                  <div className="text-xs md:text-sm text-slate-600">{testimonial.role}</div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-center gap-3 md:gap-4 mt-5 md:mt-6 lg:mt-8">
        <button
          onClick={prevSlide}
          className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-white/10 backdrop-blur hover:bg-white/20 flex items-center justify-center transition"
          aria-label="Previous testimonial"
        >
          <ChevronLeft className="w-5 h-5 md:w-6 md:h-6" />
        </button>

        <div className="flex gap-2">
          {testimonials.map((_, index) => (
            <button
              key={index}
              onClick={() => setCurrentSlide(index)}
              className={`h-3 rounded-full transition-all duration-300 ${
                index === currentSlide
                  ? 'w-8 bg-white'
                  : 'w-3 bg-white/30'
              }`}
              aria-label={`Go to testimonial ${index + 1}`}
            />
          ))}
        </div>

        <button
          onClick={nextSlide}
          className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-white/10 backdrop-blur hover:bg-white/20 flex items-center justify-center transition"
          aria-label="Next testimonial"
        >
          <ChevronRight className="w-5 h-5 md:w-6 md:h-6" />
        </button>
      </div>
    </div>
  );
};

export default TestimonialCarousel;
