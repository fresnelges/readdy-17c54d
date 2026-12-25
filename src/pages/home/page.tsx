import Navbar from './components/Navbar';
import Hero from './components/Hero';
import Stats from './components/Stats';
import TrustMarquee from './components/TrustMarquee';
import Features from './components/Features';
import HowItWorks from './components/HowItWorks';
import ReferencementTeaser from './components/ReferencementTeaser';
import Testimonials from './components/Testimonials';
import ZifekBlogSection from '@/components/feature/ZifekBlogSection';
import Pricing from './components/Pricing';
import FAQ from './components/FAQ';
import CTA from './components/CTA';
import Footer from './components/Footer';
import SeoNetworkLinks from '@/components/feature/SeoNetworkLinks';

export default function Home() {
  return (
    <main className="min-h-screen bg-background-50">
      <Navbar />
      <Hero />
      <Stats />
      <TrustMarquee />
      <Features />
      <HowItWorks />
      <ReferencementTeaser />
      <ZifekBlogSection limit={3} />
      <Testimonials />
      <Pricing />
      <FAQ />
      <CTA />
      <SeoNetworkLinks />
      <Footer />
    </main>
  );
}