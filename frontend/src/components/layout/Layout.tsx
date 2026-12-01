import { useRef } from 'react';
import { useLocation, useOutlet } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import Sidebar from './Sidebar';
import MobileNav from './MobileNav';
import Header from './Header';
import { useMediaQuery } from '@/hooks/useMediaQuery';

export default function Layout() {
  const isMobile = useMediaQuery('(max-width: 768px)');
  const { pathname } = useLocation();
  const outlet = useOutlet();
  const mainRef = useRef<HTMLElement>(null);

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-canvas text-foreground">
      {!isMobile && <Sidebar />}
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main ref={mainRef} className="flex-1 overflow-y-auto px-4 pb-28 pt-4 sm:px-8 md:pb-12 md:pt-6">
          <AnimatePresence mode="wait" onExitComplete={() => mainRef.current?.scrollTo({ top: 0, behavior: 'instant' })}>
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.16, 1, 0.3, 1] } }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
            >
              {outlet}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      {isMobile && <MobileNav />}
    </div>
  );
}
