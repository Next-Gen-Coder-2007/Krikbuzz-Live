import Navbar from "../components/home/Navbar";
import Hero from "../components/home/Hero";
import MatchCentre from "../components/home/MatchCentre";
import Features from "../components/home/Features";
import HowItWorks from "../components/home/HowItWorks";
import Footer from "../components/home/Footer";

export default function Home() {
  return (
    <div className="min-h-screen bg-white text-[#111827] flex flex-col">
      <Navbar />
      <main className="flex-1">
        <Hero />
        <MatchCentre />
        <Features />
        <HowItWorks />
      </main>
      <Footer />
    </div>
  );
}
