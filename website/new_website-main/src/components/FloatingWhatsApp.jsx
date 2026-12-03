import { MessageCircle } from 'lucide-react';

const FloatingWhatsApp = () => {
  return (
    <a
      href="https://wa.me/918224000822?text=Hi%20Malwa%20Trolley"
      target="_blank"
      rel="noopener noreferrer"
      className="fixed bottom-6 right-6 z-50 bg-green-600 hover:bg-green-700 text-white p-4 rounded-full shadow-2xl transition-colors duration-200"
      aria-label="Chat on WhatsApp with Malwa Trolley"
      title="WhatsApp Malwa Trolley"
    >
      <MessageCircle className="w-7 h-7 text-white" aria-hidden="true" />
    </a>
  );
};

export default FloatingWhatsApp;
