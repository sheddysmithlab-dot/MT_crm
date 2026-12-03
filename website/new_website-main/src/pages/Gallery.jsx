import { useState, useEffect } from 'react';
import { X, ChevronLeft, ChevronRight, Play, Download, BookOpen } from 'lucide-react';
import SEO from '../seo/SEO';
import { asset } from '../utils/asset';
import IndustrialHero from '../components/IndustrialHero';
import { PAGE_SEO } from '../seo/keywords';

const catalogSlides = [
  { src: asset('data_master/Product Catalog Booklet (1)/1.png'), title: 'Catalogue Page 1' },
  { src: asset('data_master/Product Catalog Booklet (1)/2.png'), title: 'Catalogue Page 2' },
  { src: asset('data_master/Product Catalog Booklet (1)/3.png'), title: 'Catalogue Page 3' },
  { src: asset('data_master/Product Catalog Booklet (1)/4.png'), title: 'Catalogue Page 4' },
  { src: asset('data_master/Product Catalog Booklet (1)/5.png'), title: 'Catalogue Page 5' },
  { src: asset('data_master/Product Catalog Booklet (1)/6.png'), title: 'Catalogue Page 6' },
  { src: asset('data_master/Product Catalog Booklet (1)/7.png'), title: 'Catalogue Page 7' },
  { src: asset('data_master/Product Catalog Booklet (1)/8.png'), title: 'Catalogue Page 8' },
  { src: asset('data_master/Product Catalog Booklet (1)/9.png'), title: 'Catalogue Page 9' },
  { src: asset('data_master/Product Catalog Booklet (1)/10.png'), title: 'Catalogue Page 10' },
  { src: asset('data_master/Product Catalog Booklet (1)/11.png'), title: 'Catalogue Page 11' },
  { src: asset('data_master/Product Catalog Booklet (1)/12.png'), title: 'Catalogue Page 12' },
  { src: asset('data_master/Product Catalog Booklet (1)/13.png'), title: 'Catalogue Page 13' }
];

const galleryImages = [
  {
    src: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhCaBMIEk16ogKPNYqDLqZWMz0w7Kv4DMjDsDE_ls1lI0jGBKX1EnLg1kA-U5N56m8VbtNjL8YJ69ic7MhAT4leROPVuLYeOhclPEFACCvc4cbaYWBZ6DvIe8_ZOwt7MJdterXqEdgF-_4GJ1U3QRHlH8kTjJ1LPzw7Efgs8W2myIGRT_BYPBqzGFS7h8I/s1600/WhatsApp%20Image%202025-07-10%20at%203.23.01%20PM.jpeg',
    title: '22 Cu.M Box Tipper Body - Tata Signa',
    category: 'fabrication',
    description: '22 cubic meter box tipper body for Tata Signa 3235.K/.TK (10-tyre)',
    type: 'image'
  },
  {
    src: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiNhoet0VuAP-knWB75l17mQkJcskqiESdlahWRyC5vhIhPwr4KZt9dZbWsWOo0pliDZ71Wr9LGMJjiHLaq2nQsNdcrgrUmSfulY5WV4Y778ROlz-xLpbOyCWq8FiMmYxPRgNF5FNFWnl-SOlgpO6AVqPEVktRLhZFjRG42QAnBZknBxf3YRqQVdpd8sR8/s1600/WhatsApp%20Image%202025-07-10%20at%203.23.00%20PM%20(4).jpeg',
    title: 'Low Bed Chassis - Heavy Equipment Transporter',
    category: 'trailers',
    description: 'Eicher Pro 5035 based low bed platform for heavy machinery transport',
    type: 'image'
  },
  {
    src: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhTlE9W5IFa2s8TynQakSfKKlK0X9nhF0VR0-h-AwsiD1oau92dZ_Iz5Xi4wHPqjDD3ebZ2idwZDHoaVcBk2eGWUTeWu5296iE_xijfMAlWXDwqhyrMcor5H3Iwo4X1vbynORqX4c2OLcshhF9Dp8lN90BI5esdEt6gTULMcSJ2573_rZ4jWx8Mdg7l6MI/s1600/WhatsApp%20Image%202025-07-10%20at%203.23.00%20PM%20(6).jpeg',
    title: 'Stone Crusher Gitti Tipper - 6 Tyre',
    category: 'fabrication',
    description: 'Short body stone crusher tip trailer for Ashok Leyland/Eicher/Tata 6-tyre',
    type: 'image'
  },
  {
    videoUrl: 'https://youtu.be/x0naU_2f6jw',
    title: 'Work Progress 2021',
    category: 'fabrication',
    description: 'Complete fabrication work showcase from 2021',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/x0naU_2f6jw/maxresdefault.jpg'
  },
  {
    src: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhnm0vlSNZbOdtSkkAIEWshTCf7EVATttusvuvGRypBCKB5E54HVBGB6JCY8zsIEguZSUNCSHBWEW8-486b0OT6ERYbdVc7y6eJgkwvtIFFc2R5wV5PaiZcyU_65R_omordJtFHs2Td5ni5Wl5P2GGanr5owitstb0dbD40YXJko4SMoycfRNe5IkgzDTk/s577/WhatsApp_Image_2025-02-22_at_16.10.22_03ff83a7-removebg-preview.png',
    title: 'High Side Tipper Dumper Body - Tata 3530.TK',
    category: 'fabrication',
    description: 'Custom high volume dumper for fly ash, coal, and waste materials',
    type: 'image'
  },
  {
    videoUrl: 'https://youtu.be/FRVlj-v_ysA',
    title: 'Accidental Repair Work',
    category: 'repair',
    description: 'Professional accident damage repair services',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/FRVlj-v_ysA/maxresdefault.jpg'
  },
  {
    videoUrl: 'https://youtu.be/FUXCZqvDp5E',
    title: 'Complete Accidental Repair',
    category: 'repair',
    description: 'Full body repair and restoration work',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/FUXCZqvDp5E/maxresdefault.jpg'
  },
  {
    src: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEheNFbHBHza0b8eFOlTBvryhqLxf7CzgOl8pX1yzxVUTvzoaQpHYKMtmLYiyce_EXw5_TBkQEZyW9QJTP8Fw_fh2spIhzesH0xUSHqFYApF1k94pWKMO_tpXoRC1s8pRyFdNPpivQVoF9UgCTXFwFtu6bvpwNf31f4euwf47WypZlAm_U5kdrd1kF8soz4/s4160/1001027534_e500fdc30420a6073857d96f318f7d56-12_03_2025,%2023_20_55.jpg',
    title: 'Heavy Duty Dumper Body Fabrication',
    category: 'fabrication',
    description: 'Box type dumper body under fabrication for BharatBenz, Ashok Leyland, Tata',
    type: 'image'
  },
  {
    videoUrl: 'https://youtu.be/STEYDQbzo5M',
    title: 'Overload Body Modification',
    category: 'fabrication',
    description: 'Custom body modification for overload capacity',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/STEYDQbzo5M/maxresdefault.jpg'
  },
  {
    videoUrl: 'https://youtu.be/tIA9ek8rUio',
    title: 'Semi Low Bed Manufacturing',
    category: 'trailers',
    description: 'Complete semi low bed trailer fabrication process',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/tIA9ek8rUio/maxresdefault.jpg'
  },
  {
    src: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiMSWAXVQ8GpNmsGyx0zwr0ijEt-lbVbUndZCZj6RCIwe3kPYuUkrV3zM5vJum3M7D8SNBOMtE4DIQCKlzV2EjavJcxxQt0bAfliF9uz4TNtgod3dpMMHpcOM1Af4OvFZDh0ivTY6U82Rl6G3suSpIcUcqUkjXRe2oDef76l95ehSQxCnXPoBT-HPKfm2c/s1280/c4943e85-6516-45d7-bc5e-d59db79a4795.jpg',
    title: 'Semi Low Bed Platform Trailer - 40 Feet',
    category: 'trailers',
    description: 'Multi-axle hydraulic platform trailer for heavy cargo and construction machines',
    type: 'image'
  },
  {
    videoUrl: 'https://youtube.com/shorts/s_cBeBbUjac',
    title: 'Fabrication Reel - Quick Overview',
    category: 'fabrication',
    description: 'Short reel showcasing our fabrication capabilities',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/s_cBeBbUjac/maxresdefault.jpg'
  },
  {
    videoUrl: 'https://youtube.com/shorts/TBbp7OxoewM',
    title: 'Workshop Reel',
    category: 'fabrication',
    description: 'Behind the scenes at our workshop',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/TBbp7OxoewM/maxresdefault.jpg'
  },
  {
    src: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjZBQ1KTdF4-IPEnDRy3bhmXlFS68ti3u0h5GaYFqscjOAEsEw8TKSw-N649C0kow8F4p9hez2ADA7TtE9LyzNGxzjIrVFpRRgcBBHyiIy4G8uLW_v1CuYkWQepujhY-w_PBqvFfoYdJGtHPLgdBx5vfwkBZCtL62eQmM17ZzL5m8mVfWWUG9mjVketIPw/s2000/Blue%20and%20White%20Modern%20Truck%20Rental%20Flyer%20(2).jpg',
    title: 'NHAI Patrolling Petrol Unit Box',
    category: 'fabrication',
    description: 'NHAI approved highway patrolling petrol unit box for Bolero and utility vehicles',
    type: 'image'
  },
  {
    videoUrl: 'https://youtube.com/shorts/vhOY882WUO4',
    title: 'Project Highlight Reel',
    category: 'fabrication',
    description: 'Quick showcase of recent projects',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/vhOY882WUO4/maxresdefault.jpg'
  },
  {
    videoUrl: 'https://youtube.com/shorts/B28E8LePk80',
    title: 'Cabin Repairs Process',
    category: 'repair',
    description: 'Complete cabin repair and restoration',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/B28E8LePk80/maxresdefault.jpg'
  },
  {
    videoUrl: 'https://youtube.com/shorts/kJ6FLIzbr9I',
    title: 'Catalogue Showcase Reel',
    category: 'fabrication',
    description: 'Our product catalogue highlights',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/kJ6FLIzbr9I/maxresdefault.jpg'
  },
  {
    videoUrl: 'https://www.youtube.com/shorts/RvmSuO8x0bE',
    title: 'Fabrication Work Reel',
    category: 'fabrication',
    description: 'Latest fabrication work showcase',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/RvmSuO8x0bE/maxresdefault.jpg'
  },
  {
    videoUrl: 'https://youtube.com/shorts/vb5_Aks0zWA',
    title: 'Workshop Capabilities Reel',
    category: 'fabrication',
    description: 'Complete workshop facilities tour',
    type: 'video',
    thumbnail: 'https://img.youtube.com/vi/vb5_Aks0zWA/maxresdefault.jpg'
  }
];

const Gallery = () => {
  const [selectedImage, setSelectedImage] = useState(null);
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [catalogSlideIndex, setCatalogSlideIndex] = useState(0);
  const [catalogPaused, setCatalogPaused] = useState(false);
  const [hoveredCatalog, setHoveredCatalog] = useState(null);

  const filteredImages = galleryImages;

  // Auto-run catalogue slideshow (pauses while cursor is on the slider)
  useEffect(() => {
    if (catalogPaused) return undefined;
    const timer = setInterval(() => {
      setCatalogSlideIndex((prev) => (prev + 1) % catalogSlides.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [catalogPaused]);

  const pauseCatalog = () => setCatalogPaused(true);
  const resumeCatalog = () => {
    setCatalogPaused(false);
    setHoveredCatalog(null);
  };

  const nextCatalogSlide = () => {
    setCatalogSlideIndex((prev) => (prev + 1) % catalogSlides.length);
  };

  const prevCatalogSlide = () => {
    setCatalogSlideIndex((prev) => (prev - 1 + catalogSlides.length) % catalogSlides.length);
  };

  const openLightbox = (index) => {
    setSelectedImage(index);
  };

  const openVideoModal = (index) => {
    setSelectedVideo(index);
  };

  const closeLightbox = () => {
    setSelectedImage(null);
  };

  const closeVideoModal = () => {
    setSelectedVideo(null);
  };

  const showNext = () => {
    setSelectedImage((prev) => (prev + 1) % filteredImages.length);
  };

  const showPrev = () => {
    setSelectedImage((prev) => (prev - 1 + filteredImages.length) % filteredImages.length);
  };

  // Function to get YouTube embed URL
  const getYouTubeEmbedUrl = (url) => {
    let videoId = '';
    if (url.includes('youtube.com/shorts/')) {
      videoId = url.split('shorts/')[1].split('?')[0];
    } else if (url.includes('youtu.be/')) {
      videoId = url.split('youtu.be/')[1].split('?')[0];
    } else if (url.includes('youtube.com/watch?v=')) {
      videoId = url.split('v=')[1].split('&')[0];
    }
    return `https://www.youtube.com/embed/${videoId}`;
  };

  return (
    <>
      <SEO
        title={PAGE_SEO.gallery.title}
        description={PAGE_SEO.gallery.description}
        url={PAGE_SEO.gallery.path}
        keywords={PAGE_SEO.gallery.keywords}
        type={PAGE_SEO.gallery.type}
      />
    <div className="min-h-screen bg-white">
      {/* Page Header */}
      <IndustrialHero intensity="medium" compact minHeight="min-h-[28vh] md:min-h-[32vh]">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl md:text-4xl lg:text-5xl font-extrabold mb-2 md:mb-4">Project Gallery</h1>
              <p className="text-base md:text-lg lg:text-xl text-white/90 max-w-3xl">
                Browse through our portfolio of completed commercial vehicle projects
              </p>
            </div>
            <a
              href={asset('data_master/Malwa_Trolley_Catalogue.pdf')}
              download="Malwa_Trolley_Catalogue.pdf"
              className="btn bg-white text-primary hover:bg-slate-100 flex items-center gap-2 whitespace-nowrap shadow-lg"
            >
              <Download className="w-4 h-4 md:w-5 md:h-5" />
              Download Catalogue
            </a>
          </div>
      </IndustrialHero>

      {/* Product Catalogue Slideshow */}
      <section className="py-6 md:py-8 lg:py-10 bg-slate-50 overflow-x-hidden overflow-y-visible">
        <div className="container-custom mb-6 md:mb-8">
          <div className="text-center">
            <div className="inline-flex items-center gap-2 px-3 md:px-4 py-1.5 md:py-2 rounded-full bg-accent/10 text-accent mb-3 md:mb-4">
              <BookOpen className="w-3 h-3 md:w-4 md:h-4" />
              <span className="font-semibold text-xs md:text-sm">Product Catalogue</span>
            </div>
            <h2 className="text-2xl md:text-4xl lg:text-5xl font-extrabold text-primary mb-3 md:mb-4">Our Product Range</h2>
            <p className="text-sm md:text-base lg:text-lg text-slate-600 max-w-2xl mx-auto">
              Browse our complete product catalogue
              {catalogPaused ? (
                <span className="block text-xs md:text-sm text-accent mt-1 font-medium">Paused — hover a page to zoom</span>
              ) : null}
            </p>
          </div>
        </div>

        {/* Full Width Sliding Carousel */}
        <div
          className="relative py-10 md:py-14"
          onMouseEnter={pauseCatalog}
          onMouseLeave={resumeCatalog}
          onTouchStart={pauseCatalog}
        >
          <div
            className="flex transition-transform duration-500 ease-in-out"
            style={{ transform: `translateX(-${catalogSlideIndex * 16.666}%)` }}
          >
            {catalogSlides.map((slide, index) => {
              const isHovered = hoveredCatalog === index;
              return (
                <div
                  key={index}
                  className="w-1/6 flex-shrink-0 px-1 md:px-2 relative"
                  style={{ zIndex: isHovered ? 40 : 1 }}
                  onMouseEnter={() => setHoveredCatalog(index)}
                  onMouseLeave={() => setHoveredCatalog(null)}
                >
                  <div
                    className={`bg-white rounded-lg overflow-hidden origin-center transition-all duration-300 ease-out cursor-zoom-in ${
                      isHovered
                        ? 'scale-[1.65] md:scale-[1.85] lg:scale-[2] shadow-[0_30px_70px_rgba(15,23,42,0.4)] ring-2 ring-accent/50 relative'
                        : hoveredCatalog !== null
                          ? 'scale-95 opacity-50 shadow-md'
                          : 'scale-100 shadow-lg'
                    }`}
                  >
                    <img
                      src={slide.src}
                      alt={slide.title}
                      className="w-full h-auto object-contain pointer-events-none"
                      draggable={false}
                    />
                  </div>
                  {isHovered ? (
                    <p className="absolute left-1/2 -translate-x-1/2 -bottom-7 md:-bottom-8 text-[10px] md:text-xs font-semibold text-primary whitespace-nowrap bg-white/95 px-2 py-0.5 rounded shadow">
                      {slide.title}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Navigation Buttons */}
          <button
            type="button"
            onClick={prevCatalogSlide}
            className="absolute left-2 md:left-4 top-1/2 -translate-y-1/2 w-10 h-10 md:w-12 md:h-12 rounded-full bg-white/90 hover:bg-white shadow-lg flex items-center justify-center transition z-[60]"
          >
            <ChevronLeft className="w-5 h-5 md:w-6 md:h-6 text-primary" />
          </button>

          <button
            type="button"
            onClick={nextCatalogSlide}
            className="absolute right-2 md:right-4 top-1/2 -translate-y-1/2 w-10 h-10 md:w-12 md:h-12 rounded-full bg-white/90 hover:bg-white shadow-lg flex items-center justify-center transition z-[60]"
          >
            <ChevronRight className="w-5 h-5 md:w-6 md:h-6 text-primary" />
          </button>
        </div>

        {/* Slide Indicators */}
        <div className="flex justify-center gap-2 mt-4 md:mt-6">
          {catalogSlides.map((_, index) => (
            <button
              key={index}
              type="button"
              onClick={() => setCatalogSlideIndex(index)}
              className={`h-2 rounded-full transition-all ${
                index === catalogSlideIndex ? 'w-8 bg-accent' : 'w-2 bg-slate-300'
              }`}
            />
          ))}
        </div>

        {/* Page Counter */}
        <div className="text-center mt-3 md:mt-4">
          <span className="text-sm md:text-base text-slate-600 font-semibold">
            Page {catalogSlideIndex + 1} of {catalogSlides.length}
          </span>
        </div>
      </section>

      {/* Gallery Grid */}
      <section className="py-6 md:py-8 lg:py-10">
        <div className="container-custom">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
            {filteredImages.map((item, index) => (
              <div
                key={index}
                onClick={() => item.type === 'video' ? openVideoModal(index) : openLightbox(index)}
                className="gallery-item cursor-pointer"
              >
                {item.type === 'video' ? (
                  <>
                    <img src={item.thumbnail} alt={item.title} className="w-full h-full object-cover" loading="lazy" />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 hover:bg-black/30 transition-colors">
                      <div className="w-16 h-16 md:w-20 md:h-20 rounded-full bg-accent flex items-center justify-center shadow-2xl transform hover:scale-110 transition-transform">
                        <Play className="w-8 h-8 md:w-10 md:h-10 text-white ml-1" fill="white" />
                      </div>
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-end p-4 md:p-6">
                      <h3 className="text-white font-bold text-sm md:text-base lg:text-lg">{item.title}</h3>
                    </div>
                  </>
                ) : (
                  <>
                    <img src={item.src} alt={item.title} className="w-full h-full object-cover" loading="lazy" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 hover:opacity-100 transition-opacity duration-300 flex items-end p-4 md:p-6">
                      <h3 className="text-white font-bold text-sm md:text-base lg:text-lg">{item.title}</h3>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Video Modal */}
      {selectedVideo !== null && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95">
          <button
            onClick={closeVideoModal}
            className="absolute top-4 right-4 md:top-6 md:right-6 w-10 h-10 md:w-12 md:h-12 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur flex items-center justify-center transition z-10"
          >
            <X className="w-5 h-5 md:w-6 md:h-6 text-white" />
          </button>

          <div className="max-w-5xl w-full px-4">
            <div className="relative w-full" style={{ paddingBottom: '56.25%' }}>
              <iframe
                src={getYouTubeEmbedUrl(filteredImages[selectedVideo].videoUrl)}
                className="absolute top-0 left-0 w-full h-full rounded-lg"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                title={filteredImages[selectedVideo].title}
              />
            </div>
            <p className="text-white text-center mt-3 md:mt-4 text-base md:text-lg font-semibold">
              {filteredImages[selectedVideo].title}
            </p>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {selectedImage !== null && filteredImages[selectedImage].type === 'image' && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95">
          <button
            onClick={closeLightbox}
            className="absolute top-4 right-4 md:top-6 md:right-6 w-10 h-10 md:w-12 md:h-12 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur flex items-center justify-center transition z-10"
          >
            <X className="w-5 h-5 md:w-6 md:h-6 text-white" />
          </button>

          <button
            onClick={showPrev}
            className="absolute left-2 md:left-6 top-1/2 -translate-y-1/2 w-10 h-10 md:w-12 md:h-12 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur flex items-center justify-center transition"
          >
            <ChevronLeft className="w-5 h-5 md:w-6 md:h-6 text-white" />
          </button>

          <button
            onClick={showNext}
            className="absolute right-2 md:right-6 top-1/2 -translate-y-1/2 w-10 h-10 md:w-12 md:h-12 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur flex items-center justify-center transition"
          >
            <ChevronRight className="w-5 h-5 md:w-6 md:h-6 text-white" />
          </button>

          <div className="max-w-5xl max-h-[80vh] px-4">
            <img
              src={filteredImages[selectedImage].src}
              alt={filteredImages[selectedImage].title}
              className="max-w-full max-h-[80vh] object-contain rounded-lg"
            />
            <p className="text-white text-center mt-3 md:mt-4 text-base md:text-lg font-semibold">
              {filteredImages[selectedImage].title}
            </p>
          </div>
        </div>
      )}
    </div>
    </>
  );
};

export default Gallery;
