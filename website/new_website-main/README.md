# Malwa Trolley - React Website

Modern, responsive website for Malwa Trolley - Commercial Vehicle Body Building Services in Indore.

## 🚀 Tech Stack

- **React 18** - UI Library
- **Vite** - Build Tool & Dev Server
- **Tailwind CSS** - Utility-first CSS Framework
- **React Router** - Client-side Routing
- **Lucide React** - Icon Library
- **Framer Motion** - Animation Library

## ✨ Features

- ⚡ Lightning-fast performance with Vite
- 🎨 Modern UI with Tailwind CSS
- 📱 Fully responsive design
- 🎭 Smooth animations and transitions
- 🔍 SEO optimized
- ♿ Accessible components
- 🎯 Interactive elements (carousels, lightbox, etc.)
- 📊 Animated statistics counters
- 💬 Testimonial carousel
- 🖼️ Gallery with lightbox
- 📝 Contact form with WhatsApp integration
- 📍 Google Maps integration

## 📦 Installation

```bash
# Install dependencies
npm install
```

## 🛠️ Development

```bash
# Start development server
npm run dev
```

Visit `http://localhost:3000` in your browser.

## 🏗️ Build for Production

```bash
# Create production build
npm run build

# Preview production build
npm run preview
```

## 📁 Project Structure

```
src/
├── components/          # Reusable components
│   ├── Header.jsx
│   ├── Footer.jsx
│   ├── FloatingWhatsApp.jsx
│   └── TestimonialCarousel.jsx
├── pages/              # Page components
│   ├── Home.jsx
│   ├── Services.jsx
│   ├── Gallery.jsx
│   ├── Contact.jsx
│   ├── Estimate.jsx
│   ├── Insurance.jsx
│   └── Track.jsx
├── hooks/              # Custom React hooks
│   └── useAnimations.js
├── utils/              # Utility functions
│   └── animations.js
├── App.jsx            # Main app component
├── main.jsx          # Entry point
└── index.css         # Global styles
```

## 🎨 Customization

### Colors

Edit `tailwind.config.js` to customize the color scheme:

```js
colors: {
  primary: '#0f172a',
  accent: '#DC2626',
  gold: '#F59E0B',
  // Add more colors
}
```

### Animations

Custom animations are defined in `tailwind.config.js` under `keyframes` and `animation`.

## 🌐 Pages

1. **Home** - Hero section, services, projects, testimonials
2. **Services** - Complete service listings with details
3. **Gallery** - Project gallery with filtering and lightbox
4. **Contact** - Contact form, map, and contact information
5. **Estimate** - Get free estimate form
6. **Insurance** - Insurance claim process and services
7. **Track** - Track job status

## 📱 Contact Integration

All forms integrate with WhatsApp for instant communication:
- Contact form
- Estimate request form
- Direct WhatsApp button

## 🔧 Configuration

### Environment Variables

Create a `.env` file if needed:

```env
VITE_WHATSAPP_NUMBER=918224000821
VITE_GOOGLE_MAPS_API_KEY=your_key_here
```

## 📄 License

ISC

## 👥 Contact

- **Phone**: +91 822 4000 821 / +91 822 4000 828
- **Email**: malwatrolley@gmail.com
- **Address**: 122/1, Bypass Road, Nayta Mundla, Indore - 452020

## 🙏 Credits

Built with ❤️ for Malwa Trolley
