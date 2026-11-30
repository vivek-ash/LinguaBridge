import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import MobileNav from './MobileNav';
import Header from './Header';
import { useMediaQuery } from '@/hooks/useMediaQuery';

export default function Layout() {
  const isMobile = useMediaQuery('(max-width: 768px)');

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      {/* Soft background with 4 blurred floating pastel blobs (animate-float) */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
        <div className="absolute -top-24 left-[38%] size-80 rounded-full bg-sun-soft blur-3xl animate-float" />
        <div className="absolute top-10 right-[-6rem] size-96 rounded-full bg-sky-soft blur-3xl animate-float [animation-delay:-3s]" />
        <div className="absolute bottom-[-8rem] right-[20%] size-96 rounded-full bg-mint-soft blur-3xl animate-float [animation-delay:-6s]" />
        <div className="absolute bottom-10 left-[-6rem] size-72 rounded-full bg-rose-soft blur-3xl animate-float [animation-delay:-4s]" />
      </div>

      <div className="relative flex min-h-screen">
        {!isMobile && <Sidebar />}
        <div className="flex min-w-0 flex-1 flex-col h-screen overflow-hidden">
          <Header />
          <main className="flex-1 overflow-y-auto px-5 pb-16 pt-2 sm:px-8">
            <Outlet />
          </main>
        </div>
      </div>
      {isMobile && <MobileNav />}
    </div>
  );
}
