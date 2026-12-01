import React, { useState } from 'react';
import { ArrowRight, Home, PictureInPicture2, ShieldCheck, Smartphone, Volume2 } from 'lucide-react';
import type { DeviceRole } from '../types';

interface LandingPageProps {
  onGetStarted: (preferredRole?: DeviceRole) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onGetStarted,
}) => {
  const [imageFailed, setImageFailed] = useState(false);
  const heroArtUrl = `${import.meta.env.BASE_URL}assets/aistudio/cribwatch_99f140af.jpg`;

  return (
    <div className="min-h-screen bg-[#F5F1E8] dark:bg-[#121417] text-[#292421] dark:text-stone-100 flex flex-col transition-colors duration-200">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-16 border-b border-[#E3DCCF] dark:border-stone-800/80 bg-[#F5F1E8]/90 dark:bg-[#121417]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-semibold tracking-tight text-[#292421] dark:text-white whitespace-nowrap shrink-0"
          >
            CribWatch
          </a>

          <nav
            aria-label="Landing sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#6A6157] dark:text-stone-400"
          >
            <a
              href="#how-it-works"
              className="hover:text-[#292421] dark:hover:text-white hover:underline underline-offset-8 decoration-[#0F5E5E] transition-colors whitespace-nowrap shrink-0"
            >
              How it works
            </a>
            <a
              href="#features"
              className="hover:text-[#292421] dark:hover:text-white hover:underline underline-offset-8 decoration-[#0F5E5E] transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#privacy"
              className="hover:text-[#292421] dark:hover:text-white hover:underline underline-offset-8 decoration-[#0F5E5E] transition-colors whitespace-nowrap shrink-0"
            >
              Privacy
            </a>
            <button
              type="button"
              onClick={() => onGetStarted('viewer')}
              className="hover:text-[#292421] dark:hover:text-white hover:underline underline-offset-8 decoration-[#0F5E5E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Parent Viewer
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onGetStarted('camera')}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 sm:px-5 rounded-xl bg-[#0F5E5E] hover:bg-[#0B4A4A] dark:bg-[#2EB3A8] dark:hover:bg-[#3FC3B8] text-white dark:text-stone-950 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-16 md:pt-14 md:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
            {/* Left Proposition */}
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-sm font-medium text-[#6A6157] dark:text-stone-400">
                Two-phone nursery monitor · Built for quiet nights at home
              </p>

              <h1
                className="font-display font-semibold tracking-tight text-[#292421] dark:text-stone-50 [text-wrap:balance]"
                style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.6rem)', lineHeight: 1.08 }}
              >
                Keep a gentle eye on your baby, right from your phone.
              </h1>

              <p className="text-base sm:text-lg text-[#5C5349] dark:text-stone-300 leading-relaxed max-w-xl">
                Turn any spare phone into a quiet crib camera and watch live from your pocket or
                laptop. Listen for soft sounds, soothe with your voice, and pop the video out while
                you go about your day.
              </p>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <button
                  type="button"
                  onClick={() => onGetStarted('camera')}
                  className="min-h-[50px] px-7 rounded-2xl bg-[#0F5E5E] hover:bg-[#0B4A4A] dark:bg-[#2EB3A8] dark:hover:bg-[#3FC3B8] text-white dark:text-stone-950 font-semibold text-sm inline-flex items-center gap-2.5 active:scale-[0.99] transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onGetStarted('viewer')}
                  className="min-h-[44px] text-sm font-medium text-[#292421] dark:text-stone-200 underline underline-offset-4 decoration-[#0F5E5E]/50 hover:decoration-[#0F5E5E] transition whitespace-nowrap cursor-pointer"
                >
                  Open Parent Viewer
                </button>
              </div>

              <div className="pt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6A6157] dark:text-stone-400">
                <span>No extra hardware</span>
                <span aria-hidden="true">·</span>
                <span>Night vision &amp; cry alerts</span>
                <span aria-hidden="true">·</span>
                <span>Private peer-to-peer stream</span>
              </div>
            </div>

            {/* Right Framed Storybook Illustration */}
            <div className="lg:col-span-6 flex">
              <figure className="w-full rounded-3xl bg-[#EAE3D5] dark:bg-[#191C21] border border-[#DDD4C5] dark:border-stone-800 p-3 sm:p-4 flex flex-col">
                <div className="flex-1 min-h-[360px] lg:min-h-[480px] rounded-2xl overflow-hidden bg-[#E5DEC9] dark:bg-stone-900">
                  {!imageFailed ? (
                    <img
                      src={heroArtUrl}
                      alt="Warm storybook illustration of a mother welcoming and hugging her child in a cozy home hallway"
                      referrerPolicy="no-referrer"
                      onError={() => setImageFailed(true)}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#EAE3D5] to-[#DCD3C1] dark:from-stone-900 dark:to-stone-800">
                      <Home className="w-10 h-10 text-[#0F5E5E] dark:text-[#2EB3A8] mb-3" />
                      <p className="font-display text-lg font-medium text-[#292421] dark:text-stone-100">
                        CribWatch at Home
                      </p>
                      <p className="text-xs text-[#6A6157] dark:text-stone-400 mt-1">
                        Warm, reliable nursery monitoring on the phones you already own.
                      </p>
                    </div>
                  )}
                </div>
                <figcaption className="pt-3 px-1 text-xs text-[#6A6157] dark:text-stone-400">
                  <span>Made for calm evenings and busy mornings</span>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section
          id="how-it-works"
          className="border-t border-[#E3DCCF] dark:border-stone-800/80 py-16 md:py-20"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292421] dark:text-white [text-wrap:balance]">
                Up and running in thirty seconds with two phones
              </h2>
              <p className="text-sm sm:text-base text-[#5C5349] dark:text-stone-400">
                No accounts to register and no camera boxes to mount. Open CribWatch in any browser
                and pair with a single room code.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
              <div className="space-y-2.5 pt-4 border-t border-[#D6CEC0] dark:border-stone-800">
                <div className="font-mono text-xs font-semibold text-[#0F5E5E] dark:text-[#2EB3A8] tabular-nums">
                  01
                </div>
                <h3 className="font-display text-lg font-semibold text-[#292421] dark:text-white">
                  Set a spare phone near the crib
                </h3>
                <p className="text-sm text-[#5C5349] dark:text-stone-400 leading-relaxed">
                  Tap Baby Camera and enter a 4-digit room code. Screen blackout dims the display
                  so the nursery stays dark and peaceful.
                </p>
              </div>

              <div className="space-y-2.5 pt-4 border-t border-[#D6CEC0] dark:border-stone-800">
                <div className="font-mono text-xs font-semibold text-[#B5486E] dark:text-rose-400 tabular-nums">
                  02
                </div>
                <h3 className="font-display text-lg font-semibold text-[#292421] dark:text-white">
                  Open CribWatch on your phone
                </h3>
                <p className="text-sm text-[#5C5349] dark:text-stone-400 leading-relaxed">
                  Choose Parent Viewer on your own phone or laptop using the same room code—or open
                  the invite link directly.
                </p>
              </div>

              <div className="space-y-2.5 pt-4 border-t border-[#D6CEC0] dark:border-stone-800">
                <div className="font-mono text-xs font-semibold text-[#5D7A92] dark:text-sky-400 tabular-nums">
                  03
                </div>
                <h3 className="font-display text-lg font-semibold text-[#292421] dark:text-white">
                  Watch, listen, or pop video out
                </h3>
                <p className="text-sm text-[#5C5349] dark:text-stone-400 leading-relaxed">
                  Hear gentle room sound, speak softly back, get notified on cries or movement, and
                  float a mini video window while multitasking.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Bento */}
        <section
          id="features"
          className="border-t border-[#E3DCCF] dark:border-stone-800/80 py-16 md:py-20"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292421] dark:text-white [text-wrap:balance]">
              Calm essentials for every room
            </h2>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Primary Wide Card */}
              <div className="lg:col-span-7 rounded-3xl border border-[#DDD4C5] dark:border-stone-800 bg-[#FAF7F0] dark:bg-[#191C21] p-7 sm:p-9 flex flex-col justify-between gap-8">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F5E5E] dark:text-[#2EB3A8]">
                    <Smartphone className="w-4 h-4" />
                    <span>Night vision &amp; two-way soothing</span>
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-[#292421] dark:text-white [text-wrap:balance]">
                    Check in clearly without tiptoeing to the door
                  </h3>
                  <p className="text-sm sm:text-base text-[#5C5349] dark:text-stone-400 leading-relaxed max-w-xl">
                    Low-light enhancement brightens dim rooms without shining a harsh light. If
                    your little one wakes, hold Talk to comfort them immediately or turn on a warm
                    screen nightlight and soft white noise.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-6 border-t border-[#E5DEC9] dark:border-stone-800">
                  <div>
                    <div className="text-sm font-semibold text-[#292421] dark:text-white">
                      OLED Blackout
                    </div>
                    <p className="text-xs text-[#6A6157] dark:text-stone-400 mt-1">
                      Keeps the crib phone dark so light never disturbs sleep.
                    </p>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[#292421] dark:text-white">
                      Cry &amp; Motion Alerts
                    </div>
                    <p className="text-xs text-[#6A6157] dark:text-stone-400 mt-1">
                      Chimes on your parent phone with an instant snapshot log.
                    </p>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[#292421] dark:text-white">
                      Lullaby &amp; Torch
                    </div>
                    <p className="text-xs text-[#6A6157] dark:text-stone-400 mt-1">
                      Play calming rain or toggle a gentle glow remotely.
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Column Stacked Cards */}
              <div className="lg:col-span-5 flex flex-col gap-6">
                <div className="flex-1 rounded-3xl border border-[#DDD4C5] dark:border-stone-800 bg-[#EFE9DC] dark:bg-[#191C21] p-7 space-y-3">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#B5486E] dark:text-rose-400">
                    <PictureInPicture2 className="w-4 h-4" />
                    <span>Floating video on laptop</span>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-[#292421] dark:text-white">
                    Pop out the crib view while you work
                  </h3>
                  <p className="text-sm text-[#5C5349] dark:text-stone-400 leading-relaxed">
                    Keep a small floating video corner above your browser tabs or documents so you
                    can read, cook, or catch up while watching naptime.
                  </p>
                </div>

                <div
                  id="privacy"
                  className="flex-1 rounded-3xl border border-[#DDD4C5] dark:border-stone-800 bg-[#FAF7F0] dark:bg-[#191C21] p-7 space-y-3"
                >
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F5E5E] dark:text-[#2EB3A8]">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Private room-code encryption</span>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-[#292421] dark:text-white">
                    Your video stays between your devices
                  </h3>
                  <p className="text-sm text-[#5C5349] dark:text-stone-400 leading-relaxed">
                    Audio and video travel peer-to-peer without cloud storage or sign-ups. Add an
                    optional private PIN to encrypt every room signal end-to-end.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Calm Closing CTA Band */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-16 md:pb-20">
          <div className="rounded-3xl bg-[#0F5E5E] dark:bg-[#183939] text-[#FAF7F0] p-8 sm:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight [text-wrap:balance]">
                Ready to monitor your baby from your phone?
              </h2>
              <p className="text-sm sm:text-base text-[#DCECEB]">
                Open the CribWatch monitor, enter a room code, and connect in seconds.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onGetStarted('camera')}
              className="min-h-[50px] px-7 rounded-2xl bg-[#FAF7F0] hover:bg-white text-[#0F5E5E] font-semibold text-sm inline-flex items-center gap-2.5 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E3DCCF] dark:border-stone-800/80 py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#6A6157] dark:text-stone-400">
          <div className="flex flex-wrap items-center gap-5">
            <span className="font-display text-sm font-semibold text-[#292421] dark:text-white">
              CribWatch
            </span>
            <button
              type="button"
              onClick={() => onGetStarted('camera')}
              className="hover:text-[#292421] dark:hover:text-white transition cursor-pointer"
            >
              Open Monitor
            </button>
            <a href="#how-it-works" className="hover:text-[#292421] dark:hover:text-white transition">
              How it works
            </a>
            <a href="#privacy" className="hover:text-[#292421] dark:hover:text-white transition">
              Privacy
            </a>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-[#0F5E5E] dark:text-[#2EB3A8]" />
            <span>Direct device-to-device baby monitor</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
